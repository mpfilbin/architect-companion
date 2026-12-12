// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { useDialogs, useNotifier, uiPortsContext } from "../../src/ui/ports";
import Probe from "../support/PortsProbe.svelte";
import { RecordingNotifier } from "../support/doubles/RecordingNotifier";
import { StubDialogs } from "../support/doubles/StubDialogs";
import { render } from "../support/svelte";

describe("The ports a screen reads from its context", () => {
  describe("when they were provided", () => {
    it("gives the notifier", () => {
      const notifier = new RecordingNotifier();
      const seen: unknown[] = [];
      render(Probe, { read: () => seen.push(useNotifier()) }, uiPortsContext({ notifier, dialogs: new StubDialogs() }));
      expect(seen).toEqual([notifier]);
    });

    it("gives the dialogs", () => {
      const dialogs = new StubDialogs();
      const seen: unknown[] = [];
      render(Probe, { read: () => seen.push(useDialogs()) }, uiPortsContext({ notifier: new RecordingNotifier(), dialogs }));
      expect(seen).toEqual([dialogs]);
    });

    it("keeps what else the context carried", () => {
      const extra = new Map<unknown, unknown>([["k", "v"]]);
      expect(uiPortsContext({ notifier: new RecordingNotifier(), dialogs: new StubDialogs() }, extra).get("k")).toBe("v");
    });
  });

  describe("when they were not provided", () => {
    it("says which one is missing", () => {
      expect(() => render(Probe, { read: () => useDialogs() })).toThrow("No dialogs was provided to this screen");
    });
  });
});
