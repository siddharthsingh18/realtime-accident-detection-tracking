import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { StreamWebSocket } from "../api/websocket";

vi.mock("../api/client", () => ({
  API_TOKEN_CHANGED_EVENT: "rad-api-token-changed",
  api: {
    createWebSocketTicket: vi.fn().mockResolvedValue({ ticket: "single-use-ticket" }),
  },
}));

describe("StreamWebSocket Client", () => {
  let mockWsInstance: any;
  const originalWebSocket = global.WebSocket;

  beforeEach(() => {
    vi.useFakeTimers();
    mockWsInstance = {
      readyState: 1, // OPEN
      send: vi.fn(),
      close: vi.fn(),
      binaryType: "blob",
      onopen: null,
      onmessage: null,
      onclose: null,
      onerror: null,
    };

    global.WebSocket = vi.fn().mockImplementation(() => mockWsInstance) as any;
    (global.WebSocket as any).OPEN = 1;
  });

  afterEach(() => {
    vi.useRealTimers();
    global.WebSocket = originalWebSocket;
  });

  const connectClient = async (callbacks: {
    onTelemetry: ReturnType<typeof vi.fn>;
    onFrame: ReturnType<typeof vi.fn>;
    onStatus: ReturnType<typeof vi.fn>;
  }) => {
    const client = new StreamWebSocket("sess_123", callbacks);
    client.connect();
    await vi.waitFor(() => expect(global.WebSocket).toHaveBeenCalled());
    return client;
  };

  it("uses an authorized ticket subprotocol and dispatches telemetry", async () => {
    const onTelemetry = vi.fn();
    const onFrame = vi.fn();
    const onStatus = vi.fn();

    const client = await connectClient({
      onTelemetry,
      onFrame,
      onStatus,
    });
    expect(global.WebSocket).toHaveBeenCalledWith(
      expect.stringContaining("/api/sessions/sess_123/stream"),
      ["rad-auth", "rad-auth.single-use-ticket"]
    );

    // Trigger onopen
    mockWsInstance.onopen();
    expect(onStatus).toHaveBeenCalledWith("connected");

    // Send valid telemetry JSON
    const sampleMsg = {
      frame_idx: 5,
      fps: 25.0,
      timestamp_ms: 200,
      vehicles_in_frame: 4,
      vehicles_total_unique: 4,
      confirmed_accidents: 0,
      zones: [],
      events: [],
    };
    mockWsInstance.onmessage({ data: JSON.stringify(sampleMsg) });

    expect(onTelemetry).toHaveBeenCalledWith(sampleMsg);
    client.close();
  });

  it("dispatches binary frame blob to onFrame callback", async () => {
    const onTelemetry = vi.fn();
    const onFrame = vi.fn();
    const onStatus = vi.fn();

    const client = await connectClient({
      onTelemetry,
      onFrame,
      onStatus,
    });

    const dummyBlob = new Blob(["jpegdata"], { type: "image/jpeg" });
    mockWsInstance.onmessage({ data: dummyBlob });

    expect(onFrame).toHaveBeenCalledWith(dummyBlob);
    client.close();
  });

  it("handles abnormal disconnect by attempting exponential reconnect", async () => {
    const onTelemetry = vi.fn();
    const onFrame = vi.fn();
    const onStatus = vi.fn();

    const client = await connectClient({
      onTelemetry,
      onFrame,
      onStatus,
    });
    mockWsInstance.onopen();

    // Abnormal close (code 1006)
    mockWsInstance.onclose({ code: 1006 });
    expect(onStatus).toHaveBeenCalledWith("reconnecting", expect.stringContaining("attempt 1"));

    // Fast forward timer by 1000ms
    vi.advanceTimersByTime(1100);
    await vi.waitFor(() => expect(global.WebSocket).toHaveBeenCalledTimes(2));
    expect(global.WebSocket).toHaveBeenCalledTimes(2);

    client.close();
  });

  it("drops malformed message without crashing the stream handler", async () => {
    const onTelemetry = vi.fn();
    const onFrame = vi.fn();
    const onStatus = vi.fn();

    const client = await connectClient({
      onTelemetry,
      onFrame,
      onStatus,
    });
    mockWsInstance.onopen();

    // 1. Valid handshake message
    const validHandshake = {
      frame_idx: 0,
      fps: 30.0,
      timestamp_ms: 100,
      vehicles_in_frame: 0,
      vehicles_total_unique: 0,
      confirmed_accidents: 0,
      zones: [],
      events: [],
    };
    mockWsInstance.onmessage({ data: JSON.stringify(validHandshake) });
    expect(onTelemetry).toHaveBeenCalledTimes(1);

    // 2. Corrupted non-JSON string should not crash
    expect(() => {
      mockWsInstance.onmessage({ data: "CORRUPTED_RAW_TEXT_NOT_JSON" });
    }).not.toThrow();

    // 3. Malformed telemetry structure missing required fields should be dropped safely
    expect(() => {
      mockWsInstance.onmessage({ data: JSON.stringify({ garbage: 123 }) });
    }).not.toThrow();

    // Callback should not have been called for malformed messages
    expect(onTelemetry).toHaveBeenCalledTimes(1);
    client.close();
  });
});
