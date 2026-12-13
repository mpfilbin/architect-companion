// @vitest-environment jsdom
import { flushSync, mount, unmount } from "svelte";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { uiPortsContext } from "../../../src/ui/ports";
import SourceEditorHarness from "./SourceEditorHarness.svelte";
import { RecordingNotifier } from "../../support/doubles/RecordingNotifier";
import { RecordingSourceEditors } from "../../support/doubles/RecordingSourceEditors";
import { StubDialogs } from "../../support/doubles/StubDialogs";

function open(props: { text?: string; type?: string } = {}) {
  const sourceEditors = new RecordingSourceEditors();
  const onchange = vi.fn();
  const target = document.body.appendChild(document.createElement("div"));
  const context = uiPortsContext({ notifier: new RecordingNotifier(), dialogs: new StubDialogs(), sourceEditors });
  const screen = mount(SourceEditorHarness, { target, props: { text: "a", type: "mermaid", onchange, ...props }, context } as never) as unknown as {
    replace(text: string, reloaded?: boolean): void;
    markErrorLine(line: number | null): void;
    goToLine(line: number): void;
  };
  let closed = false;
  const close = () => {
    if (!closed) unmount(screen as never);
    closed = true;
  };
  onTestFinished(() => {
    close();
    target.remove();
  });
  flushSync();
  return { sourceEditors, onchange, target, screen, close, editor: () => sourceEditors.made[0] };
}

describe("The source editor screen", () => {
  describe("when it opens", () => {
    it("makes one editor", () => {
      expect(open().sourceEditors.made).toHaveLength(1);
    });

    it("gives it the text and the diagram type", () => {
      expect(open({ text: "graph TD", type: "d2" }).editor().options).toMatchObject({ text: "graph TD", type: "d2" });
    });

    it("mounts it in its own element", () => {
      const { target, editor } = open();
      expect(editor().parent).toBe(target.querySelector(".ac-source"));
    });
  });

  describe("when the user types", () => {
    it("reports the text", () => {
      const { editor, onchange } = open();
      editor().type("b");
      expect(onchange).toHaveBeenCalledWith("b");
    });
  });

  describe("when the text changes outside the editor", () => {
    it("replaces it as a change that can be undone", () => {
      const { editor, screen } = open();
      screen.replace("formatted");
      flushSync();
      expect(editor().texts.at(-1)).toEqual({ text: "formatted", fresh: false });
    });

    it("replaces it as a fresh start when it was reloaded from disk", () => {
      const { editor, screen } = open();
      screen.replace("from disk", true);
      flushSync();
      expect(editor().texts.at(-1)).toEqual({ text: "from disk", fresh: true });
    });
  });

  describe("when told about an error line", () => {
    it("marks it", () => {
      const { editor, screen } = open();
      screen.markErrorLine(3);
      screen.markErrorLine(null);
      expect(editor().errorLines).toEqual([3, null]);
    });

    it("goes to a line", () => {
      const { editor, screen } = open();
      screen.goToLine(5);
      expect(editor().goneTo).toEqual([5]);
    });
  });

  describe("when it closes", () => {
    it("destroys the editor", () => {
      const { editor, close } = open();
      close();
      expect(editor().destroyed).toBe(true);
    });
  });
});
