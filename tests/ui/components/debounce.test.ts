import { afterEach, describe, expect, it, vi } from "vitest";
import { Debounced } from "../../../src/ui/components/debounce";

afterEach(() => vi.useRealTimers());

describe("Debounced", () => {
  it("runs once after the delay, restarting on each schedule", () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const d = new Debounced(600, run);
    d.schedule();
    vi.advanceTimersByTime(500);
    d.schedule();
    vi.advanceTimersByTime(500);
    expect(run).not.toHaveBeenCalled();
    expect(d.pending).toBe(true);
    vi.advanceTimersByTime(100);
    expect(run).toHaveBeenCalledTimes(1);
    expect(d.pending).toBe(false);
  });

  it("flush runs a pending call now, and does nothing when idle", () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const d = new Debounced(600, run);
    d.flush();
    expect(run).not.toHaveBeenCalled();
    d.schedule();
    d.flush();
    expect(run).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(600);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("cancel drops a pending call", () => {
    vi.useFakeTimers();
    const run = vi.fn();
    const d = new Debounced(600, run);
    d.schedule();
    d.cancel();
    vi.advanceTimersByTime(600);
    expect(run).not.toHaveBeenCalled();
    expect(d.pending).toBe(false);
  });
});
