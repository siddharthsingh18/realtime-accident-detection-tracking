import { API_TOKEN_CHANGED_EVENT, getStoredApiToken } from "./client";

export type AlertStreamStatus = "connecting" | "connected" | "reconnecting" | "error";
export type AlertStreamEvent = { event: string; data: string };

export function parseSseBlock(block: string): AlertStreamEvent | null {
  let event = "message";
  const data: string[] = [];

  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith(":")) continue;
    const separator = line.indexOf(":");
    const field = separator < 0 ? line : line.slice(0, separator);
    const value = separator < 0 ? "" : line.slice(separator + 1).replace(/^ /, "");
    if (field === "event") event = value;
    if (field === "data") data.push(value);
  }

  return data.length ? { event, data: data.join("\n") } : null;
}

const getAlertStreamUrl = () => {
  const baseUrl = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
  return `${baseUrl}/api/alerts/stream`;
};

export function connectAlertStream(
  onEvent: (event: AlertStreamEvent) => void,
  onStatus: (status: AlertStreamStatus) => void
): () => void {
  const controller = new AbortController();
  let stopped = false;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let retryDelayMs = 1000;
  let wakeRetry: (() => void) | undefined;
  let wakeForTokenChange: (() => void) | undefined;

  const handleTokenChanged = () => wakeForTokenChange?.();
  window.addEventListener(API_TOKEN_CHANGED_EVENT, handleTokenChanged);

  const waitBeforeRetry = () =>
    new Promise<void>((resolve) => {
      wakeRetry = resolve;
      retryTimer = setTimeout(() => {
        wakeRetry = undefined;
        resolve();
      }, retryDelayMs);
    });

  const run = async () => {
    while (!stopped) {
      onStatus(retryDelayMs === 1000 ? "connecting" : "reconnecting");
      try {
        const token = getStoredApiToken();
        const headers: Record<string, string> = { Accept: "text/event-stream" };
        if (token) headers.Authorization = `Bearer ${token}`;

        const response = await fetch(getAlertStreamUrl(), {
          headers,
          signal: controller.signal,
        });
        if (response.status === 401 || response.status === 403) {
          onStatus("error");
          await new Promise<void>((resolve) => {
            wakeForTokenChange = resolve;
          });
          wakeForTokenChange = undefined;
          if (stopped) return;
          retryDelayMs = 1000;
          continue;
        }
        if (!response.ok || !response.body) {
          throw new Error(`Alert stream returned HTTP ${response.status}`);
        }

        retryDelayMs = 1000;
        onStatus("connected");
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (!stopped) {
          const { value, done } = await reader.read();
          buffer += decoder.decode(value, { stream: !done });
          const blocks = buffer.split(/\r?\n\r?\n/);
          buffer = blocks.pop() ?? "";
          for (const block of blocks) {
            const event = parseSseBlock(block);
            if (event) onEvent(event);
          }
          if (done) break;
        }
      } catch {
        if (stopped) return;
      }

      if (stopped) return;
      onStatus("reconnecting");
      await waitBeforeRetry();
      retryDelayMs = Math.min(retryDelayMs * 2, 15000);
    }
  };

  void run();
  return () => {
    stopped = true;
    controller.abort();
    if (retryTimer) clearTimeout(retryTimer);
    wakeRetry?.();
    window.removeEventListener(API_TOKEN_CHANGED_EVENT, handleTokenChanged);
    wakeForTokenChange?.();
  };
}
