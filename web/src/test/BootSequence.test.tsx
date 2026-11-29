import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { BootSequence } from "../components/BootSequence";
import { useSessionStore } from "../store/useSessionStore";

describe("BootSequence Component", () => {
  beforeEach(() => {
    sessionStorage.clear();
    useSessionStore.setState({ effectsQuality: "high" });
  });

  it("renders system checks and reticle on initial boot", () => {
    const onComplete = vi.fn();
    render(<BootSequence onComplete={onComplete} />);

    expect(screen.getByRole("dialog", { name: /Mission Control System Initialization/i })).toBeInTheDocument();
    expect(screen.getByText("MISSION CONTROL KERNEL")).toBeInTheDocument();
    expect(screen.getByText(/Click or press ESC to skip/i)).toBeInTheDocument();
  });

  it("skips immediately when clicked", () => {
    const onComplete = vi.fn();
    render(<BootSequence onComplete={onComplete} />);

    const dialog = screen.getByRole("dialog", { name: /Mission Control System Initialization/i });
    fireEvent.click(dialog);

    expect(onComplete).toHaveBeenCalled();
    expect(sessionStorage.getItem("rad_boot_shown")).toBe("true");
  });

  it("skips on Escape keydown", () => {
    const onComplete = vi.fn();
    render(<BootSequence onComplete={onComplete} />);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onComplete).toHaveBeenCalled();
  });

  it("bypasses if effectsQuality is off", () => {
    useSessionStore.setState({ effectsQuality: "off" });
    const onComplete = vi.fn();
    render(<BootSequence onComplete={onComplete} />);

    expect(onComplete).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("bypasses if already shown in this session", () => {
    sessionStorage.setItem("rad_boot_shown", "true");
    const onComplete = vi.fn();
    render(<BootSequence onComplete={onComplete} />);

    expect(onComplete).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
