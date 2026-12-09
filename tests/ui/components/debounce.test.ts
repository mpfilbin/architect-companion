import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Debounced } from "../../../src/ui/components/debounce";

describe("Debouncing a call", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  describe("when it is scheduled twice", () => {
    const scheduled = () => {
      const run = vi.fn();
      const d = new Debounced(600, run);
      d.schedule();
      vi.advanceTimersByTime(500);
      d.schedule();
      vi.advanceTimersByTime(500);
      return { run, d };
    };

    it("restarts the delay on each schedule, so it has not run yet", () => {
      expect(scheduled().run).not.toHaveBeenCalled();
    });

    it("is pending", () => {
      expect(scheduled().d.pending).toBe(true);
    });

    it("runs once after the delay", () => {
      const { run } = scheduled();
      vi.advanceTimersByTime(100);
      expect(run).toHaveBeenCalledTimes(1);
    });

    it("is no longer pending once it has run", () => {
      const { d } = scheduled();
      vi.advanceTimersByTime(100);
      expect(d.pending).toBe(false);
    });
  });

  describe("when it is flushed", () => {
    it("does nothing while idle", () => {
      const run = vi.fn();
      new Debounced(600, run).flush();
      expect(run).not.toHaveBeenCalled();
    });

    it("runs a pending call now", () => {
      const run = vi.fn();
      const d = new Debounced(600, run);
      d.schedule();
      d.flush();
      expect(run).toHaveBeenCalledTimes(1);
    });

    it("does not run it again when the delay passes", () => {
      const run = vi.fn();
      const d = new Debounced(600, run);
      d.schedule();
      d.flush();
      vi.advanceTimersByTime(600);
      expect(run).toHaveBeenCalledTimes(1);
    });
  });

  describe("when it is cancelled", () => {
    const cancelled = () => {
      const run = vi.fn();
      const d = new Debounced(600, run);
      d.schedule();
      d.cancel();
      vi.advanceTimersByTime(600);
      return { run, d };
    };

    it("drops the pending call", () => {
      expect(cancelled().run).not.toHaveBeenCalled();
    });

    it("is no longer pending", () => {
      expect(cancelled().d.pending).toBe(false);
    });
  });
});
