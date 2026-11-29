import { beforeEach, describe, expect, it } from "vitest";
import { getStoredApiToken, saveApiToken } from "../api/client";

describe("API token browser storage", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it("stores tokens for the current browser session only", () => {
    saveApiToken(" session-token ");

    expect(sessionStorage.getItem("rad_api_token")).toBe("session-token");
    expect(localStorage.getItem("rad_api_token")).toBeNull();
  });

  it("moves an existing persistent token into session storage and removes the persistent copy", () => {
    localStorage.setItem("rad_api_token", "legacy-token");

    expect(getStoredApiToken()).toBe("legacy-token");
    expect(sessionStorage.getItem("rad_api_token")).toBe("legacy-token");
    expect(localStorage.getItem("rad_api_token")).toBeNull();
  });

  it("clears the token from both browser storage locations", () => {
    sessionStorage.setItem("rad_api_token", "session-token");
    localStorage.setItem("rad_api_token", "legacy-token");

    saveApiToken("");

    expect(sessionStorage.getItem("rad_api_token")).toBeNull();
    expect(localStorage.getItem("rad_api_token")).toBeNull();
  });
});
