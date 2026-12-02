import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PublicCameraImportModal } from "../components/PublicCameraImportModal";
import { api } from "../api/client";

describe("PublicCameraImportModal", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("imports TfL JamCams, shows TfL attribution, and triggers onImported callback", async () => {
    const spy = vi.spyOn(api, "importPublicCameras").mockResolvedValue({
      provider: "tfl_jamcams",
      imported_count: 1,
      cameras: [
        {
          id: "tfl_00001_07450",
          name: "Piccadilly Circus",
          source: "https://example.com/piccadilly.mp4",
          lat: 51.5096,
          lng: -0.13484,
          heading: null,
          notes: "TfL JamCams",
          settings_profile: {},
          ignore_region: [],
          created_at: "2026-12-01T00:00:00Z",
        },
      ],
    });
    const onImported = vi.fn();
    const onClose = vi.fn();

    render(<PublicCameraImportModal open={true} onClose={onClose} onImported={onImported} />);

    expect(screen.getByText(/Powered by TfL Open Data/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Road \/ Junction Filter/i), {
      target: { value: "Piccadilly" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Import to Map/i }));

    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith({
        provider: "tfl_jamcams",
        district: undefined,
        search: "Piccadilly",
        limit: 10,
        mode: "video",
      });
    });
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("shows Caltrans attribution and graceful unreachable error in the modal", async () => {
    vi.spyOn(api, "importPublicCameras").mockRejectedValue(
      new Error("Caltrans feed unreachable, try again later or use TfL")
    );
    const onImported = vi.fn();
    const onClose = vi.fn();

    render(<PublicCameraImportModal open={true} onClose={onClose} onImported={onImported} />);

    fireEvent.click(screen.getByText(/Caltrans CWWP2/i));
    expect(screen.getByText(/Data provided by Caltrans CWWP2/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Import to Map/i }));

    expect(
      await screen.findByText("Caltrans feed unreachable, try again later or use TfL")
    ).toBeInTheDocument();
    expect(onImported).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
