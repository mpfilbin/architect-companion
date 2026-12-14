// @vitest-environment jsdom
import { mount } from "svelte";
import { describe, expect, it } from "vitest";
import { useDialogs, useIcons, useNotifier, uiPortsContext } from "../../src/ui/ports";
import Probe from "../support/PortsProbe.svelte";
import { RecordingNotifier } from "../support/doubles/RecordingNotifier";
import { StubDialogs } from "../support/doubles/StubDialogs";
import { RecordingIcons } from "../support/doubles/RecordingIcons";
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

    it("gives the icons", () => {
      const icons = new RecordingIcons();
      const seen: unknown[] = [];
      render(Probe, { read: () => seen.push(useIcons()) }, uiPortsContext({ notifier: new RecordingNotifier(), dialogs: new StubDialogs(), icons }));
      expect(seen).toEqual([icons]);
    });

    it("keeps what else the context carried", () => {
      const extra = new Map<unknown, unknown>([["k", "v"]]);
      expect(uiPortsContext({ notifier: new RecordingNotifier(), dialogs: new StubDialogs() }, extra).get("k")).toBe("v");
    });
  });

  describe("when no icons were provided", () => {
    it("gives icons that draw nothing, since icons only decorate", () => {
      const seen: { setIcon: (el: HTMLElement, name: string) => void }[] = [];
      mount(Probe, { target: document.body, props: { read: () => seen.push(useIcons()) } });
      const el = document.createElement("span");
      seen[0].setIcon(el, "folder");
      expect(el.hasAttribute("data-icon")).toBe(false);
    });
  });

  describe("when they were not provided", () => {
    it("says which one is missing", () => {
      expect(() => render(Probe, { read: () => useDialogs() })).toThrow("No dialogs was provided to this screen");
    });
  });
});
