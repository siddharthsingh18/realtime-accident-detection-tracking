import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import "../i18n/config";
import { FocusView } from "../pages/FocusView";
import { ApiError, api } from "../api/client";
import { useSessionStore } from "../store/useSessionStore";

const connectMock = vi.fn();
const closeMock = vi.fn();

vi.mock("../api/websocket", () => ({
  StreamWebSocket: vi.fn().mockImplementation(() => ({
    connect: connectMock,
    close: closeMock,
    pause: vi.fn(),
    resume: vi.fn(),
  })),
}));

describe("FocusView Live CCTV, Calibration Warning & Quality Badges", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    connectMock.mockClear();
    closeMock.mockClear();
    useSessionStore.setState({
      status: "idle",
      source: "sample1",
      sessionId: null,
      telemetry: null,
      error: null,
      isMock: false,
      toasts: [],
    });
  });

  it("auto-selects Live CCTV, shows uncalibrated banner + looping badge, and renders 409 error", async () => {
    vi.spyOn(api, "getCamera").mockResolvedValue({
      id: "tfl_00001_07450",
      name: "Piccadilly Circus",
      source: "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00001.07450.mp4",
      lat: 51.5096,
      lng: -0.13484,
      heading: 90,
      notes: "TfL JamCams",
      settings_profile: {},
      ignore_region: [],
      created_at: "2026-12-01T00:00:00Z",
    });
    vi.spyOn(api, "getCameraCalibration").mockResolvedValue(null);
    const createSpy = vi
      .spyOn(api, "createSession")
      .mockRejectedValue(
        new ApiError(
          409,
          "Hardware capacity reached: maximum of 4 concurrent camera sessions supported."
        )
      );

    render(
      <MemoryRouter initialEntries={["/camera/tfl_00001_07450"]}>
        <Routes>
          <Route path="/camera/:id" element={<FocusView />} />
        </Routes>
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/This camera is not calibrated\. Speed and kinematic alerts may be inaccurate\./i)
    ).toBeInTheDocument();

    expect(screen.getByText(/Looping clip, not live/i)).toBeInTheDocument();
    expect(screen.getByText(/Road CCTV Stream \(Piccadilly Circus\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Powered by TfL Open Data/i)).toBeInTheDocument();
    expect(screen.getByText(/Idle - open to start analysis/i)).toBeInTheDocument();
    expect(
      screen.getByText("https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00001.07450.mp4")
    ).toBeInTheDocument();

    const calibrateLink = screen.getByRole("link", { name: /Calibrate Camera/i });
    expect(calibrateLink).toHaveAttribute(
      "href",
      "/cameras?camera=tfl_00001_07450#calibration"
    );

    expect(screen.getByText(/Peak Velocity \(approx\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Start/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(
        "stream",
        expect.any(Object),
        undefined,
        "tfl_00001_07450"
      );
    });

    expect(
      await screen.findByText(/maximum of 4 concurrent camera sessions supported/i)
    ).toBeInTheDocument();
  });

  it("shows snapshot mode badge and suppresses speed metrics for JPEG snapshot cameras", async () => {
    vi.spyOn(api, "getCamera").mockResolvedValue({
      id: "tfl_snap_1",
      name: "A406 Snapshot",
      source: "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00002.00865.jpg",
      lat: 51.6,
      lng: -0.01,
      heading: 270,
      notes: "TfL JamCams",
      settings_profile: {},
      ignore_region: [],
      created_at: "2026-12-01T00:00:00Z",
    });
    vi.spyOn(api, "getCameraCalibration").mockResolvedValue({
      camera_id: "tfl_snap_1",
      image_points: [[0, 0], [1, 0], [1, 1], [0, 1]],
      ground_points: [[0, 0], [1, 0], [1, 1], [0, 1]],
      matrix: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    });

    render(
      <MemoryRouter initialEntries={["/camera/tfl_snap_1"]}>
        <Routes>
          <Route path="/camera/:id" element={<FocusView />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText(/Snapshot mode, not live/i)).toBeInTheDocument();
    expect(screen.getByText(/Single-frame detections only/i)).toBeInTheDocument();
    expect(screen.getByText(/Suppressed \(snapshot mode\)/i)).toBeInTheDocument();
    expect(
      screen.queryByText(/This camera is not calibrated/i)
    ).not.toBeInTheDocument();
  });
});
