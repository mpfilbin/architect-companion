// @vitest-environment jsdom
import { insertBracket } from "@codemirror/autocomplete";
import { undo } from "@codemirror/commands";
import { foldable, foldCode } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import type { SourceEditor } from "../../../src/kernel/ports/SourceEditors";
import { createSourceEditor } from "../../../src/infrastructure/codemirror/source-editor";

/** An editor on `text`, which is torn down after the test that made it. */
function mount(text: string, type = "mermaid", options: { claimKeys?: Parameters<typeof createSourceEditor>[1]["claimKeys"] } = {}) {
  const parent = document.body.appendChild(document.createElement("div"));
  const onchange = vi.fn();
  const editor: SourceEditor = createSourceEditor(parent, { text, type, onchange, ...options });
  let destroyed = false;
  const destroy = () => {
    if (!destroyed) editor.destroy();
    destroyed = true;
  };
  onTestFinished(() => {
    destroy();
    parent.remove();
  });
  const content = parent.querySelector<HTMLElement>(".cm-content")!;
  return { parent, content, onchange, editor, destroy, view: () => EditorView.findFromDOM(content)! };
}

const key = (el: HTMLElement, name: string, init: KeyboardEventInit = {}) =>
  el.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }));
const tab = (el: HTMLElement) => key(el, "Tab");
const shiftTab = (el: HTMLElement) => key(el, "Tab", { keyCode: 9, shiftKey: true });
const lineOf = (view: EditorView) => view.state.doc.lineAt(view.state.selection.main.head).number;

describe("The diagram source editor", () => {
  describe("when it shows text", () => {
    const shown = () => mount("flowchart LR\n  A --> B");

    it("labels it for screen readers", () => {
      expect(shown().content.getAttribute("aria-label")).toBe("Diagram source");
    });

    it("shows the text", () => {
      expect(shown().content.textContent).toBe("flowchart LR  A --> B");
    });

    it("shows line numbers", () => {
      expect(shown().parent.querySelector(".cm-lineNumbers")).not.toBeNull();
    });
  });

  describe("syntax colouring", () => {
    const coloured = () => mount('flowchart LR\n  %% note\n  A["x"] --> B').parent;

    it("colours keywords", () => {
      expect(coloured().querySelector(".ac-tok-keyword")?.textContent).toBe("flowchart");
    });

    it("colours comments", () => {
      expect(coloured().querySelector(".ac-tok-comment")?.textContent).toBe("%% note");
    });

    it("colours strings", () => {
      expect(coloured().querySelector(".ac-tok-string")?.textContent).toBe('"x"');
    });

    it("colours operators", () => {
      expect(coloured().querySelector(".ac-tok-operator")?.textContent).toBe("-->");
    });

    it("leaves ditaa as plain text", () => {
      expect(mount("+--+\n|  |\n+--+", "ditaa").parent.querySelector("[class^=ac-tok]")).toBeNull();
    });
  });

  describe("when Tab is pressed", () => {
    it("indents selected lines instead of replacing them", () => {
      const { content, onchange } = mount("A\n  B");
      key(content, "a", { keyCode: 65, ctrlKey: true });
      tab(content);
      expect(onchange).toHaveBeenLastCalledWith("  A\n    B");
    });

    it("inserts two spaces and reports the edit", () => {
      const { content, onchange } = mount("graph TD");
      tab(content);
      expect(onchange).toHaveBeenCalledWith("  graph TD");
    });

    it("measures on the next frame without an error", async () => {
      const { content, onchange } = mount("graph TD");
      tab(content);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      expect(onchange).toHaveBeenCalledTimes(1);
    });
  });

  describe("when Shift-Tab is pressed", () => {
    it("unindents the cursor's line, reporting the edit", () => {
      const { content, onchange } = mount("    A --> B\n  C");
      shiftTab(content);
      expect(onchange).toHaveBeenLastCalledWith("  A --> B\n  C");
    });

    it("unindents it fully on a second press", () => {
      const { content, onchange } = mount("    A --> B\n  C");
      shiftTab(content);
      shiftTab(content);
      expect(onchange).toHaveBeenLastCalledWith("A --> B\n  C");
    });

    it("reports nothing when there is nothing left to remove", () => {
      const { content, onchange } = mount("    A --> B\n  C");
      shiftTab(content);
      shiftTab(content);
      shiftTab(content);
      expect(onchange).toHaveBeenCalledTimes(2);
    });
  });

  describe("when the text is replaced from outside", () => {
    it("shows the new text", () => {
      const { content, editor } = mount("graph TD");
      editor.setText("graph LR");
      expect(content.textContent).toBe("graph LR");
    });

    it("does not report an edit", () => {
      const { onchange, editor } = mount("graph TD");
      editor.setText("graph LR");
      editor.setText("graph LR");
      expect(onchange).not.toHaveBeenCalled();
    });
  });

  describe("when the file has CRLF line breaks", () => {
    const crlf = () => mount("graph TD\r\n  A-->B\r\n");

    it("holds one line break per line", () => {
      expect(crlf().content.querySelectorAll(".cm-line")).toHaveLength(3);
    });

    it("does nothing when the same text is set again", () => {
      const { content, editor } = crlf();
      editor.setText("graph TD\r\n  A-->B\r\n");
      editor.setText("graph TD\n  A-->B\n");
      expect(content.querySelectorAll(".cm-line")).toHaveLength(3);
    });

    it("shows changed text without reporting an edit", () => {
      const { content, onchange, editor } = crlf();
      editor.setText("graph TD\r\n  A-->C\r\n");
      expect([content.textContent, onchange.mock.calls.length]).toEqual(["graph TD  A-->C", 0]);
    });
  });

  describe("when a replacement is undone", () => {
    it("restores the old text, as Format allows", () => {
      const { editor, view } = mount("graph TD");
      editor.setText("graph LR");
      undo(view());
      expect(view().state.doc.toString()).toBe("graph TD");
    });

    it("is reported as an edit", () => {
      const { editor, view, onchange } = mount("graph TD");
      editor.setText("graph LR");
      undo(view());
      expect(onchange).toHaveBeenCalledTimes(1);
    });

    describe("and the replacement was fresh, as a reload from disk is", () => {
      const reloaded = () => {
        const world = mount("graph TD");
        tab(world.content);
        world.onchange.mockClear();
        world.editor.setText("graph FROM DISK", { fresh: true });
        return world;
      };

      it("shows the disk text", () => {
        expect(reloaded().view().state.doc.toString()).toBe("graph FROM DISK");
      });

      it("cannot be undone", () => {
        expect(undo(reloaded().view())).toBe(false);
      });

      it("is not reported", () => {
        expect(reloaded().onchange).not.toHaveBeenCalled();
      });
    });
  });

  describe("when Ctrl+/ is pressed", () => {
    it("comments a Mermaid line with %%", () => {
      const { content, onchange } = mount("graph TD\n  A --> B");
      key(content, "/", { ctrlKey: true });
      expect(onchange).toHaveBeenLastCalledWith("%% graph TD\n  A --> B");
    });

    it("uncomments it when pressed again", () => {
      const { content, onchange } = mount("graph TD\n  A --> B");
      key(content, "/", { ctrlKey: true });
      key(content, "/", { ctrlKey: true });
      expect(onchange).toHaveBeenLastCalledWith("graph TD\n  A --> B");
    });

    it("comments a PlantUML line with '", () => {
      const { content, onchange } = mount("@startuml\nA -> B\n@enduml", "plantuml");
      key(content, "/", { ctrlKey: true });
      expect(onchange).toHaveBeenLastCalledWith("' @startuml\nA -> B\n@enduml");
    });

    it("does nothing in a type without comments", () => {
      const { content, onchange } = mount("+--+", "ditaa");
      key(content, "/", { ctrlKey: true });
      expect(onchange).not.toHaveBeenCalled();
    });
  });

  describe("when brackets and quotes are typed", () => {
    const typed = () => {
      const { view } = mount("", "plantuml");
      for (const bracket of ["(", "[", "{", '"']) view().dispatch(insertBracket(view().state, bracket)!);
      return view();
    };

    it("closes brackets and double quotes, each opening inside the one before", () => {
      expect(typed().state.doc.toString()).toBe('([{""}])');
    });

    it("leaves the cursor between the innermost pair", () => {
      expect(typed().state.selection.main.head).toBe(4);
    });

    it("does not close single quotes, which start a PlantUML comment", () => {
      expect(insertBracket(typed().state, "'")).toBeNull();
    });
  });

  describe("when Ctrl+F is pressed", () => {
    it("shows no search panel before", () => {
      expect(mount("graph TD\n  A --> B").parent.querySelector(".cm-search")).toBeNull();
    });

    it("opens a search panel", () => {
      const { parent, content } = mount("graph TD\n  A --> B");
      key(content, "f", { ctrlKey: true });
      expect(parent.querySelector(".cm-search")).not.toBeNull();
    });

    it("can replace too", () => {
      const { parent, content } = mount("graph TD\n  A --> B");
      key(content, "f", { ctrlKey: true });
      expect(parent.querySelector(".cm-search [name=replace]")).not.toBeNull();
    });
  });

  describe("marking the line an error is about", () => {
    const text = "graph TD\n  A -->\n  B";
    const marked = (parent: HTMLElement) => [...parent.querySelectorAll(".cm-line")].findIndex((line) => line.classList.contains("ac-source-error-line")) + 1;

    it("marks that line", () => {
      const { parent, editor } = mount(text);
      editor.markErrorLine(2);
      expect(marked(parent)).toBe(2);
    });

    it("marks it in the gutter", () => {
      const { parent, editor } = mount(text);
      editor.markErrorLine(2);
      expect(parent.querySelectorAll(".cm-lineNumbers .ac-source-error-gutter")).toHaveLength(1);
    });

    it("keeps the mark on that line as text is added above", () => {
      const { parent, editor, view } = mount(text);
      editor.markErrorLine(2);
      view().dispatch({ changes: { from: 0, insert: "%% new\n" } });
      expect(marked(parent)).toBe(3);
    });

    it("clears the mark", () => {
      const { parent, editor } = mount(text);
      editor.markErrorLine(2);
      editor.markErrorLine(null);
      expect(marked(parent)).toBe(0);
    });

    it("clears the gutter mark", () => {
      const { parent, editor } = mount(text);
      editor.markErrorLine(2);
      editor.markErrorLine(null);
      expect(parent.querySelector(".ac-source-error-gutter")).toBeNull();
    });

    it("marks nothing for a line the text does not have", () => {
      const { parent, editor } = mount(text);
      editor.markErrorLine(9);
      expect(marked(parent)).toBe(0);
    });
  });

  describe("going to a line", () => {
    const text = "graph TD\n  A -->\n  B";

    it("puts the cursor on it", () => {
      const { editor, view } = mount(text);
      editor.goToLine(3);
      expect(lineOf(view())).toBe(3);
    });

    it("puts the cursor at its start", () => {
      const { editor, view } = mount(text);
      editor.goToLine(3);
      expect(view().state.selection.main.head).toBe(view().state.doc.line(3).from);
    });

    it("ignores a line the text does not have", () => {
      const { editor, view } = mount(text);
      editor.goToLine(3);
      editor.goToLine(7);
      expect(lineOf(view())).toBe(3);
    });
  });

  describe("claiming Obsidian's hotkeys", () => {
    const claimed = () => {
      const release = vi.fn();
      const claimKeys = vi.fn((_keys: { modifiers: string[]; key: string; run(): void }[]) => release);
      const world = mount("graph TD", "mermaid", { claimKeys });
      const outside = document.body.appendChild(document.createElement("button"));
      onTestFinished(() => outside.remove());
      const focus = (el: HTMLElement, from: Element | null = null) => el.dispatchEvent(new FocusEvent("focusin", { bubbles: true, relatedTarget: from }));
      const blur = (el: HTMLElement, to: Element | null) => el.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: to }));
      return { ...world, release, claimKeys, outside, focus, blur };
    };

    it("claims nothing until focus enters", () => {
      expect(claimed().claimKeys).not.toHaveBeenCalled();
    });

    it("claims once when focus enters, however often it is reported", () => {
      const { content, focus, claimKeys } = claimed();
      focus(content);
      focus(content);
      expect(claimKeys).toHaveBeenCalledTimes(1);
    });

    it("takes Find and Comment", () => {
      const { content, focus, claimKeys } = claimed();
      focus(content);
      expect(claimKeys.mock.calls[0][0].map((k) => [k.modifiers, k.key])).toEqual([[["Mod"], "f"], [["Mod"], "/"]]);
    });

    it("comments the line when Comment runs", () => {
      const { content, focus, claimKeys, onchange } = claimed();
      focus(content);
      claimKeys.mock.calls[0][0].find((k) => k.key === "/")!.run();
      expect(onchange).toHaveBeenLastCalledWith("%% graph TD");
    });

    describe("and focus moves into the find bar", () => {
      const inFindBar = () => {
        const world = claimed();
        world.focus(world.content);
        world.claimKeys.mock.calls[0][0].find((k) => k.key === "f")!.run();
        const field = world.parent.querySelector<HTMLElement>(".cm-search [name=search]")!;
        return { ...world, field };
      };

      it("opens the find bar", () => {
        expect(inFindBar().field).not.toBeNull();
      });

      it("keeps the keys", () => {
        const { content, field, blur, release } = inFindBar();
        blur(content, field);
        expect(release).not.toHaveBeenCalled();
      });

      it("gives them back when focus leaves the editor", () => {
        const { content, field, outside, blur, release } = inFindBar();
        blur(content, field);
        blur(field, outside);
        expect(release).toHaveBeenCalledTimes(1);
      });

      it("claims them again when focus returns", () => {
        const { content, field, outside, blur, focus, claimKeys } = inFindBar();
        blur(content, field);
        blur(field, outside);
        focus(content, outside);
        expect(claimKeys).toHaveBeenCalledTimes(2);
      });
    });

    describe("and the editor is destroyed while it holds them", () => {
      it("gives them back", () => {
        const { content, focus, destroy, release } = claimed();
        focus(content);
        destroy();
        expect(release).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe("folding", () => {
    const foldOf = (view: EditorView, line: number) => {
      const { from, to } = view.state.doc.line(line);
      return foldable(view.state, from, to);
    };

    describe("a bracketed block", () => {
      const block = () => mount("digraph {\n  a -> b\n  b -> c\n}", "graphviz").view();

      it("folds from the opening bracket at a line's end to the closing one", () => {
        const view = block();
        expect(foldOf(view, 1)).toEqual({ from: "digraph {".length, to: view.state.doc.line(4).from });
      });

      it("does not fold a line that opens nothing", () => {
        expect(foldOf(block(), 2)).toBeNull();
      });
    });

    describe("an indented block", () => {
      const text = "sequenceDiagram\n  loop Every minute\n    A->>B: ping\n\n    B->>A: pong\n  end\n\nnote";
      const indented = () => mount(text, "mermaid");

      it("folds the more indented lines under a line, those after not", () => {
        const view = indented().view();
        expect(foldOf(view, 1)).toEqual({ from: view.state.doc.line(1).to, to: view.state.doc.line(6).to });
      });

      it("folds a nested block, blank lines inside included", () => {
        const view = indented().view();
        expect(foldOf(view, 2)).toEqual({ from: view.state.doc.line(2).to, to: view.state.doc.line(5).to });
      });

      it("does not fold a line with nothing under it", () => {
        expect(foldOf(indented().view(), 3)).toBeNull();
      });

      it("does not fold a blank line", () => {
        expect(foldOf(indented().view(), 4)).toBeNull();
      });

      it("shows a fold gutter", () => {
        expect(indented().parent.querySelector(".cm-foldGutter")).not.toBeNull();
      });

      it("folds at the cursor", () => {
        const { parent, view } = indented();
        view().dispatch({ selection: { anchor: view().state.doc.line(2).from } });
        expect(foldCode(view())).toBe(true);
        expect(parent.querySelector(".cm-foldPlaceholder")).not.toBeNull();
      });
    });
  });

  describe("the active line", () => {
    const active = () => {
      const { parent, view } = mount("graph TD\n  A --> B");
      view().dispatch({ selection: { anchor: view().state.doc.line(2).from } });
      return parent;
    };

    it("is highlighted", () => {
      expect(active().querySelector(".cm-activeLine")?.textContent).toBe("  A --> B");
    });

    it("is highlighted in the gutter", () => {
      expect(active().querySelector(".cm-lineNumbers .cm-activeLineGutter")?.textContent).toBe("2");
    });
  });
});
