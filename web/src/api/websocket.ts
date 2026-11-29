import { TelemetryMessage, TelemetryMessageSchema, PipelineSettings } from "./types";
import { API_TOKEN_CHANGED_EVENT, api } from "./client";

export type TelemetryCallback = (telemetry: TelemetryMessage) => void;
export type FrameCallback = (frameData: Blob) => void;
export type StatusCallback = (status: "connecting" | "connected" | "disconnected" | "reconnecting" | "error", details?: string) => void;
const WEBSOCKET_AUTH_PROTOCOL = "rad-auth";

export function isValidStructuralTelemetry(data: any): boolean {
  return (
    typeof data === "object" &&
    data !== null &&
    typeof data.frame_idx === "number" &&
    typeof data.fps === "number" &&
    typeof data.timestamp_ms === "number" &&
    typeof data.confirmed_accidents === "number"
  );
}

export class StreamWebSocket {
  private ws: WebSocket | null = null;
  private url: string;
  private onTelemetry: TelemetryCallback;
  private onFrame: FrameCallback;
  private onStatus: StatusCallback;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private reconnectTimer: NodeJS.Timeout | number | null = null;
  private isIntentionallyClosed = false;
  private hasValidatedHandshake = false;
  private isOpening = false;
  private readonly handleTokenChanged = () => {
    if (
      this.isIntentionallyClosed ||
      this.isOpening ||
      (this.ws && this.ws.readyState !== WebSocket.CLOSED)
    ) return;
    this.reconnectAttempts = 0;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer as number);
      this.reconnectTimer = null;
    }
    this.onStatus("connecting");
    void this.openSocket();
  };

  constructor(
    sessionId: string,
    callbacks: {
      onTelemetry: TelemetryCallback;
      onFrame: FrameCallback;
      onStatus: StatusCallback;
    }
  ) {
    const wsProto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const host = import.meta.env.VITE_WS_URL || `${wsProto}//${window.location.hostname}:8080`;
    this.url = `${host}/api/sessions/${sessionId}/stream`;
    this.onTelemetry = callbacks.onTelemetry;
    this.onFrame = callbacks.onFrame;
    this.onStatus = callbacks.onStatus;
    window.addEventListener(API_TOKEN_CHANGED_EVENT, this.handleTokenChanged);
  }

  public connect() {
    this.isIntentionallyClosed = false;
    window.addEventListener(API_TOKEN_CHANGED_EVENT, this.handleTokenChanged);
    this.onStatus("connecting");
    void this.openSocket();
  }

  private async openSocket() {
    if (this.isOpening || this.isIntentionallyClosed) return;
    this.isOpening = true;
    try {
      const { ticket } = await api.createWebSocketTicket();
      if (this.isIntentionallyClosed) return;
      this.ws = new WebSocket(this.url, [
        WEBSOCKET_AUTH_PROTOCOL,
        `${WEBSOCKET_AUTH_PROTOCOL}.${ticket}`,
      ]);
      this.ws.binaryType = "blob";

      this.ws.onopen = () => {
        this.reconnectAttempts = 0;
        this.onStatus("connected");
      };

      this.ws.onmessage = (event: MessageEvent) => {
        if (typeof event.data === "string") {
          try {
            const parsed = JSON.parse(event.data);
            if (parsed.status === "finished") {
              this.onStatus("disconnected", "Session finished");
              return;
            }

            // Always validate full Zod schema once at handshake
            if (!this.hasValidatedHandshake) {
              const validated = TelemetryMessageSchema.parse(parsed);
              this.hasValidatedHandshake = true;
              this.onTelemetry(validated);
              return;
            }

            // In production, run cheap structural check for high throughput
            const isProd = import.meta.env.PROD;
            if (isProd) {
              if (isValidStructuralTelemetry(parsed)) {
                this.onTelemetry(parsed as TelemetryMessage);
              } else {
                console.warn("Dropped malformed telemetry message:", parsed);
              }
            } else {
              // In dev and tests, validate full schema
              try {
                const validated = TelemetryMessageSchema.parse(parsed);
                this.onTelemetry(validated);
              } catch (zodErr) {
                console.warn("Dropped malformed telemetry frame in dev/test:", zodErr);
              }
            }
          } catch (e) {
            console.warn("Failed to parse telemetry frame:", e);
          }
        } else if (event.data instanceof Blob) {
          this.onFrame(event.data);
        } else if (event.data instanceof ArrayBuffer) {
          this.onFrame(new Blob([event.data], { type: "image/jpeg" }));
        }
      };

      this.ws.onerror = (err) => {
        console.warn("WebSocket stream error:", err);
      };

      this.ws.onclose = (event) => {
        if (this.isIntentionallyClosed) {
          this.onStatus("disconnected");
          return;
        }

        if (event.code === 1000) {
          this.onStatus("disconnected", "Closed normally");
          return;
        }

        this.scheduleReconnect("WebSocket connection lost");
      };
    } catch {
      if (!this.isIntentionallyClosed) {
        this.scheduleReconnect("Could not authorize the WebSocket connection");
      }
    } finally {
      this.isOpening = false;
    }
  }

  private scheduleReconnect(reason: string) {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.onStatus("error", `${reason} after retries`);
      return;
    }

    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 8000);
    this.reconnectAttempts++;
    this.onStatus("reconnecting", `Reconnecting (attempt ${this.reconnectAttempts}/${this.maxReconnectAttempts})...`);
    this.reconnectTimer = setTimeout(() => {
      if (!this.isIntentionallyClosed) void this.openSocket();
    }, delay);
  }

  public send(msg: object) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  public pause() {
    this.send({ type: "pause" });
  }

  public resume() {
    this.send({ type: "resume" });
  }

  public stop() {
    this.send({ type: "stop" });
  }

  public updateSettings(settings: Partial<PipelineSettings>) {
    this.send({ type: "settings", ...settings });
  }

  public close() {
    this.isIntentionallyClosed = true;
    window.removeEventListener(API_TOKEN_CHANGED_EVENT, this.handleTokenChanged);
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer as number);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
