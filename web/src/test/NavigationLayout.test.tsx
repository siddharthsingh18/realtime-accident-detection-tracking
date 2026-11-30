import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import "../i18n/config";
import { AppShell } from "../components/AppShell";
import { SettingsView } from "../pages/SettingsView";
import { LiveWall } from "../pages/LiveWall";
import { useSessionStore, getDefaultDevToolsEnabled } from "../store/useSessionStore";

// Mock the API calls in AppShell, SettingsView, and LiveWall
vi.mock("../api/client", () => ({
  api: {
    getSystemStatus: vi.fn().mockResolvedValue({ device: "mps", active_sessions: 0 }),
    getIncidents: vi.fn().mockResolvedValue({ incidents: [], total: 3 }),
    getCameras: vi.fn().mockResolvedValue([]),
    getHealth: vi.fn().mockResolvedValue({ status: "ok" }),
    getChannels: vi.fn().mockResolvedValue([]),
    getNotificationSettings: vi.fn().mockResolvedValue({
      email_enabled: false,
      webhook_enabled: false,
      slack_enabled: false,
      telegram_enabled: false,
      recipients: [],
      min_confidence_to_notify: 0.8,
    }),
    createSession: vi.fn().mockResolvedValue({ session_id: "test-session-123" }),
    sendTestNotification: vi.fn().mockResolvedValue({ success: true }),
  },
}));
vi.mock("../api/alertStream", () => ({
  connectAlertStream: vi.fn(() => () => undefined),
}));

const renderInAct = async (ui: ReactNode) => {
  let result: ReturnType<typeof render>;
  await act(async () => {
    result = render(ui);
    await Promise.resolve();
  });
  return result!;
};

describe("Grouped Navigation and Developer Tools Layout", () => {
  beforeEach(() => {
    localStorage.clear();
    useSessionStore.setState({
      devToolsEnabled: false,
      unreviewedCount: 3,
      cameraTelemetry: {},
      status: "idle",
    });
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("renders the grouped sidebar with SURVEILLANCE, INCIDENTS, and ADMINISTRATION", async () => {
    await renderInAct(
      <MemoryRouter initialEntries={["/"]}>
        <AppShell />
      </MemoryRouter>
    );

    // Section headers
    expect(screen.getByText("SURVEILLANCE")).toBeInTheDocument();
    expect(screen.getByText("INCIDENTS")).toBeInTheDocument();
    expect(screen.getByText("ADMINISTRATION")).toBeInTheDocument();

    // Standard items
    expect(screen.queryByRole("link", { name: "Live Wall" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Tactical Map" })).not.toBeInTheDocument();
    expect(screen.getByText("Focus View")).toBeInTheDocument();
    expect(screen.getByText("Incident Queue")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Traffic Intel" })).not.toBeInTheDocument();
    expect(screen.getByText("Cameras")).toBeInTheDocument();
    expect(screen.getByText("Settings")).toBeInTheDocument();

    // Incident badge rendered
    expect(screen.getAllByText("3").length).toBeGreaterThan(0);
  });

  it("hides Developer Tools (Analyze, A/B Compare, Evaluation) when devToolsEnabled is false", async () => {
    useSessionStore.setState({ devToolsEnabled: false });

    await renderInAct(
      <MemoryRouter initialEntries={["/"]}>
        <AppShell />
      </MemoryRouter>
    );

    expect(screen.queryByText("DEVELOPER TOOLS")).not.toBeInTheDocument();
    expect(screen.queryByText("Analyze")).not.toBeInTheDocument();
    expect(screen.queryByText("A/B Compare")).not.toBeInTheDocument();
    expect(screen.queryByText("Evaluation")).not.toBeInTheDocument();
  });

  it("keeps Developer Tools out of the sidebar when enabled", async () => {
    useSessionStore.setState({ devToolsEnabled: true });

    await renderInAct(
      <MemoryRouter initialEntries={["/"]}>
        <AppShell />
      </MemoryRouter>
    );

    expect(screen.queryByText("DEVELOPER TOOLS")).not.toBeInTheDocument();
    expect(screen.queryByText("Analyze")).not.toBeInTheDocument();
    expect(screen.queryByText("A/B Compare")).not.toBeInTheDocument();
    expect(screen.queryByText("Evaluation")).not.toBeInTheDocument();
  });

  it("shows the slim banner when accessing /analyze directly while devToolsEnabled is false", async () => {
    useSessionStore.setState({ devToolsEnabled: false });

    await renderInAct(
      <MemoryRouter initialEntries={["/analyze"]}>
        <Routes>
          <Route path="/" element={<AppShell />}>
            <Route path="analyze" element={<div>Analyze Studio Content</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    // Slim banner appears
    expect(
      await screen.findByText(/Enable Developer tools in Settings to show it in the command palette/i)
    ).toBeInTheDocument();

    // Route target content is also rendered
    expect(screen.getByText("Analyze Studio Content")).toBeInTheDocument();
  });

  it("does not show the slim banner on /analyze when devToolsEnabled is true", async () => {
    useSessionStore.setState({ devToolsEnabled: true });

    await renderInAct(
      <MemoryRouter initialEntries={["/analyze"]}>
        <Routes>
          <Route path="/" element={<AppShell />}>
            <Route path="analyze" element={<div>Analyze Studio Content</div>} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    expect(
      screen.queryByText(/Enable Developer tools in Settings to show it in the menu/i)
    ).not.toBeInTheDocument();
  });

  it("toggles developer tools in SettingsView and persists to localStorage", async () => {
    await renderInAct(
      <MemoryRouter initialEntries={["/settings"]}>
        <SettingsView />
      </MemoryRouter>
    );

    const devToggle = await screen.findByRole("switch");
    expect(devToggle).toHaveAttribute("aria-checked", "false");

    // Click toggle to enable
    fireEvent.click(devToggle);
    expect(useSessionStore.getState().devToolsEnabled).toBe(true);
    expect(localStorage.getItem("rad_dev_tools_enabled")).toBe("true");

    // Toggle back off
    fireEvent.click(devToggle);
    expect(useSessionStore.getState().devToolsEnabled).toBe(false);
    expect(localStorage.getItem("rad_dev_tools_enabled")).toBe("false");
  });

  it("getDefaultDevToolsEnabled correctly reads from localStorage", () => {
    localStorage.setItem("rad_dev_tools_enabled", "true");
    expect(getDefaultDevToolsEnabled()).toBe(true);

    localStorage.setItem("rad_dev_tools_enabled", "false");
    expect(getDefaultDevToolsEnabled()).toBe(false);
  });

  it("shows empty state on Live Wall when no cameras are connected", async () => {
    useSessionStore.setState({ cameraTelemetry: {}, tileCameras: [] });

    await renderInAct(
      <MemoryRouter initialEntries={["/"]}>
        <LiveWall />
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/No cameras connected\. Add a camera in Cameras, or enable Developer tools to analyze an uploaded video\./i)
    ).toBeInTheDocument();
    expect(screen.getByText("Add Camera in Cameras")).toBeInTheDocument();
  });
});
