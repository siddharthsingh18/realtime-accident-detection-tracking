import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { OfflineResultPanel } from "../components/OfflineResultPanel";
import { api } from "../api/client";
import { MOCK_TELEMETRY_SEQUENCE } from "../mock/mockData";
import { useSessionStore } from "../store/useSessionStore";

vi.mock("../api/client", () => ({
  api: {
    getProcessedSessionOutput: vi.fn(),
  },
}));

describe("OfflineResultPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSessionStore.setState({
      source: "upload",
      status: "running",
      sessionId: "session-123",
      telemetry: MOCK_TELEMETRY_SEQUENCE[0],
    });
  });

  it("shows all-frame processing progress for uploaded videos", () => {
    render(<OfflineResultPanel />);

    expect(screen.getByText("Processing every video frame offline")).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "Offline video processing progress" })).toBeTruthy();
  });

  it("loads the annotated result after offline processing finishes", async () => {
    vi.mocked(api.getProcessedSessionOutput).mockResolvedValue(new Blob(["video"]));
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:processed-video");
    useSessionStore.setState({ status: "finished" });

    render(<OfflineResultPanel />);

    await waitFor(() => {
      expect(screen.getByLabelText("Annotated processed video").getAttribute("src")).toBe(
        "blob:processed-video"
      );
    });
    expect(api.getProcessedSessionOutput).toHaveBeenCalledWith("session-123");
  });
});
