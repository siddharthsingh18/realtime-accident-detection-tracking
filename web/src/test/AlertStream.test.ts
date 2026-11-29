import { afterEach, describe, expect, it, vi } from "vitest";
import { connectAlertStream, parseSseBlock } from "../api/alertStream";
import { saveApiToken } from "../api/client";

describe("authenticated alert stream", () => {
  afterEach(() => {
    saveApiToken("");
    vi.unstubAllGlobals();
  });

  it("parses named events and multiline data while ignoring comments", () => {
    expect(parseSseBlock(
      ": heartbeat\nevent: confirmed\ndata: {\"zone_id\":\ndata: 7}"
    )).toEqual({ event: "confirmed", data: "{\"zone_id\":\n7}" });
  });

  it("sends the session-only bearer token in the request header", async () => {
    saveApiToken("stream-token");
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("event: connected\ndata: {\"status\":\"listening\"}\n\n")
    );
    vi.stubGlobal("fetch", fetchMock);
    const onStatus = vi.fn();
    const stop = connectAlertStream(vi.fn(), onStatus);

    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({
      Authorization: "Bearer stream-token",
      Accept: "text/event-stream",
    });
    expect(onStatus).toHaveBeenCalledWith("connected");
    stop();
  });

  it("dispatches received named events without EventSource", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("event: confirmed\ndata: {\"zone_id\":7}\n\n")
    );
    vi.stubGlobal("fetch", fetchMock);
    const onEvent = vi.fn();
    const stop = connectAlertStream(onEvent, vi.fn());

    await vi.waitFor(() =>
      expect(onEvent).toHaveBeenCalledWith({
        event: "confirmed",
        data: "{\"zone_id\":7}",
      })
    );
    stop();
  });
});
