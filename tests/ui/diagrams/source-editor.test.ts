// @vitest-environment jsdom
import { insertBracket } from "@codemirror/autocomplete";
import { undo } from "@codemirror/commands";
import { foldable, foldCode } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSourceEditor, type SourceEditor } from "../../../src/ui/diagrams/source-editor";

let editor: SourceEditor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
  document.body.innerHTML = "";
});

function mount(text: string, type = "mermaid") {
  const parent = document.body.appendChild(document.createElement("div"));
  const onchange = vi.fn();
  editor = createSourceEditor(parent, { text, type, onchange });
  const content = parent.querySelector<HTMLElement>(".cm-content")!;
  return { parent, content, onchange };
}

const tab = (el: HTMLElement) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));

describe("createSourceEditor", () => {
  it("indents selected lines with Tab instead of replacing them", () => {
    const { content, onchange } = mount("A\n  B");
    content.dispatchEvent(new KeyboardEvent("keydown", { key: "a", keyCode: 65, ctrlKey: true, bubbles: true, cancelable: true }));
    tab(content);
    expect(onchange).toHaveBeenLastCalledWith("  A\n    B");
  });

  it("unindents the cursor's line with Shift-Tab, reporting the edit", () => {
    const { content, onchange } = mount("    A --> B\n  C");
    const shiftTab = () => content.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", keyCode: 9, shiftKey: true, bubbles: true, cancelable: true }));
    shiftTab();
    expect(onchange).toHaveBeenLastCalledWith("  A --> B\n  C");
    shiftTab();
    shiftTab(); // nothing left to remove
    expect(onchange).toHaveBeenLastCalledWith("A --> B\n  C");
    expect(onchange).toHaveBeenCalledTimes(2);
  });

  it("shows the text with line numbers, labelled for screen readers", () => {
    const { parent, content } = mount("flowchart LR\n  A --> B");
    expect(content.getAttribute("aria-label")).toBe("Diagram source");
    expect(content.textContent).toBe("flowchart LR  A --> B");
    expect(parent.querySelector(".cm-lineNumbers")).not.toBeNull();
  });

  it("colours tokens with ac-tok classes", () => {
    const { parent } = mount('flowchart LR\n  %% note\n  A["x"] --> B');
    expect(parent.querySelector(".ac-tok-keyword")?.textContent).toBe("flowchart");
    expect(parent.querySelector(".ac-tok-comment")?.textContent).toBe("%% note");
    expect(parent.querySelector(".ac-tok-string")?.textContent).toBe('"x"');
    expect(parent.querySelector(".ac-tok-operator")?.textContent).toBe("-->");
  });

  it("shows ditaa as plain text", () => {
    const { parent } = mount("+--+\n|  |\n+--+", "ditaa");
    expect(parent.querySelector("[class^=ac-tok]")).toBeNull();
  });

  it("reports edits, and Tab inserts two spaces", () => {
    const { content, onchange } = mount("graph TD");
    tab(content);
    expect(onchange).toHaveBeenCalledWith("  graph TD");
  });

  it("measures on the frame after an edit scrolls to the cursor, without an error", async () => {
    const { content, onchange } = mount("graph TD");
    tab(content);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(onchange).toHaveBeenCalledTimes(1);
  });

  it("replaces the text from outside without reporting an edit", () => {
    const { content, onchange } = mount("graph TD");
    editor!.setText("graph LR");
    editor!.setText("graph LR");
    expect(content.textContent).toBe("graph LR");
    expect(onchange).not.toHaveBeenCalled();
  });

  it("holds a CRLF file with one line break per line, and setting the same text does nothing", () => {
    const { content, onchange } = mount("graph TD\r\n  A-->B\r\n");
    expect(content.querySelectorAll(".cm-line")).toHaveLength(3);
    editor!.setText("graph TD\r\n  A-->B\r\n");
    editor!.setText("graph TD\n  A-->B\n");
    expect(content.querySelectorAll(".cm-line")).toHaveLength(3);
    expect(onchange).not.toHaveBeenCalled();
    editor!.setText("graph TD\r\n  A-->C\r\n");
    expect(content.textContent).toBe("graph TD  A-->C");
    expect(onchange).not.toHaveBeenCalled();
  });

  it("lets a replacement be undone, as Format is, but not a fresh one, as a reload from disk is", () => {
    const { content, onchange } = mount("graph TD");
    const view = EditorView.findFromDOM(content)!;
    editor!.setText("graph LR");
    expect(undo(view)).toBe(true);
    expect(view.state.doc.toString()).toBe("graph TD");
    expect(onchange).toHaveBeenCalledTimes(1); // the undo is an edit, and is reported

    onchange.mockClear();
    tab(content);
    expect(onchange).toHaveBeenCalledTimes(1);
    editor!.setText("graph FROM DISK", { fresh: true });
    expect(view.state.doc.toString()).toBe("graph FROM DISK");
    expect(undo(view)).toBe(false);
    expect(view.state.doc.toString()).toBe("graph FROM DISK");
    expect(onchange).toHaveBeenCalledTimes(1); // the reload itself is not reported
  });

  const key = (el: HTMLElement, name: string, init: KeyboardEventInit = {}) =>
    el.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }));
  const lineOf = (view: EditorView) => view.state.doc.lineAt(view.state.selection.main.head).number;

  it("comments lines in and out with Ctrl or Cmd+/, with the diagram type's own marker", () => {
    const mermaid = mount("graph TD\n  A --> B");
    key(mermaid.content, "/", { ctrlKey: true });
    expect(mermaid.onchange).toHaveBeenLastCalledWith("%% graph TD\n  A --> B");
    key(mermaid.content, "/", { ctrlKey: true });
    expect(mermaid.onchange).toHaveBeenLastCalledWith("graph TD\n  A --> B");
    editor!.destroy();
    const plantuml = mount("@startuml\nA -> B\n@enduml", "plantuml");
    key(plantuml.content, "/", { ctrlKey: true });
    expect(plantuml.onchange).toHaveBeenLastCalledWith("' @startuml\nA -> B\n@enduml");
  });

  it("does nothing for Ctrl+/ in a type without comments", () => {
    const { content, onchange } = mount("+--+", "ditaa");
    key(content, "/", { ctrlKey: true });
    expect(onchange).not.toHaveBeenCalled();
  });

  it("closes brackets and double quotes as they are typed, but not single quotes, which start a PlantUML comment", () => {
    const { content } = mount("", "plantuml");
    const view = EditorView.findFromDOM(content)!;
    for (const bracket of ["(", "[", "{", '"']) view.dispatch(insertBracket(view.state, bracket)!);
    // Each opens inside the one before, with the cursor between the pair.
    expect(view.state.doc.toString()).toBe('([{""}])');
    expect(view.state.selection.main.head).toBe(4);
    expect(insertBracket(view.state, "'")).toBeNull();
  });

  it("opens a search panel with Ctrl or Cmd+F, which can replace too", () => {
    const { parent, content } = mount("graph TD\n  A --> B");
    expect(parent.querySelector(".cm-search")).toBeNull();
    key(content, "f", { ctrlKey: true });
    const panel = parent.querySelector<HTMLElement>(".cm-search");
    expect(panel).not.toBeNull();
    expect(panel!.querySelector("[name=replace]")).not.toBeNull();
  });

  it("marks the line an error is about, keeps the mark on that line as text is added above, and clears it", () => {
    const { parent, content } = mount("graph TD\n  A -->\n  B");
    const view = EditorView.findFromDOM(content)!;
    const marked = () => [...parent.querySelectorAll(".cm-line")].findIndex((line) => line.classList.contains("ac-source-error-line")) + 1;
    editor!.markErrorLine(2);
    expect(marked()).toBe(2);
    expect(parent.querySelectorAll(".cm-lineNumbers .ac-source-error-gutter")).toHaveLength(1);
    view.dispatch({ changes: { from: 0, insert: "%% new\n" } });
    expect(marked()).toBe(3);
    editor!.markErrorLine(null);
    expect(marked()).toBe(0);
    expect(parent.querySelector(".ac-source-error-gutter")).toBeNull();
    editor!.markErrorLine(9);
    expect(marked()).toBe(0);
  });

  it("goes to a line, putting the cursor at its start, and ignores a line the text does not have", () => {
    const { content } = mount("graph TD\n  A -->\n  B");
    const view = EditorView.findFromDOM(content)!;
    editor!.goToLine(3);
    expect(lineOf(view)).toBe(3);
    expect(view.state.selection.main.head).toBe(view.state.doc.line(3).from);
    editor!.goToLine(7);
    expect(lineOf(view)).toBe(3);
  });

  it("takes Find and Comment from Obsidian's hotkeys while focus is in it, find bar included, and gives them back", () => {
    const parent = document.body.appendChild(document.createElement("div"));
    const outside = document.body.appendChild(document.createElement("button"));
    const release = vi.fn();
    const claimKeys = vi.fn((_keys: { modifiers: string[]; key: string; run(): void }[]) => release);
    const onchange = vi.fn();
    editor = createSourceEditor(parent, { text: "graph TD", type: "mermaid", onchange, claimKeys });
    const content = parent.querySelector<HTMLElement>(".cm-content")!;
    const focus = (el: HTMLElement, from: Element | null = null) => el.dispatchEvent(new FocusEvent("focusin", { bubbles: true, relatedTarget: from }));
    const blur = (el: HTMLElement, to: Element | null) => el.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: to }));
    expect(claimKeys).not.toHaveBeenCalled();
    focus(content);
    focus(content);
    expect(claimKeys).toHaveBeenCalledTimes(1);
    const keys = claimKeys.mock.calls[0][0];
    expect(keys.map((key) => [key.modifiers, key.key])).toEqual([[["Mod"], "f"], [["Mod"], "/"]]);
    keys.find((key) => key.key === "/")!.run();
    expect(onchange).toHaveBeenLastCalledWith("%% graph TD");
    keys.find((key) => key.key === "f")!.run();
    const field = parent.querySelector<HTMLElement>(".cm-search [name=search]")!;
    expect(field).not.toBeNull();
    // Moving into the find bar keeps the keys; leaving the editor gives them back.
    blur(content, field);
    expect(release).not.toHaveBeenCalled();
    blur(field, outside);
    expect(release).toHaveBeenCalledTimes(1);
    focus(content, outside);
    expect(claimKeys).toHaveBeenCalledTimes(2);
    editor.destroy();
    editor = null;
    expect(release).toHaveBeenCalledTimes(2);
  });

  const foldOf = (view: EditorView, line: number) => {
    const { from, to } = view.state.doc.line(line);
    return foldable(view.state, from, to);
  };

  it("folds a block from the bracket that opens it at a line's end to the one that closes it", () => {
    const { content } = mount("digraph {\n  a -> b\n  b -> c\n}", "graphviz");
    const view = EditorView.findFromDOM(content)!;
    expect(foldOf(view, 1)).toEqual({ from: "digraph {".length, to: view.state.doc.line(4).from });
    expect(foldOf(view, 2)).toBeNull();
  });

  it("folds the more indented lines under a line, blank lines inside included, those after not", () => {
    const { parent, content } = mount("sequenceDiagram\n  loop Every minute\n    A->>B: ping\n\n    B->>A: pong\n  end\n\nnote", "mermaid");
    const view = EditorView.findFromDOM(content)!;
    expect(foldOf(view, 1)).toEqual({ from: view.state.doc.line(1).to, to: view.state.doc.line(6).to });
    expect(foldOf(view, 2)).toEqual({ from: view.state.doc.line(2).to, to: view.state.doc.line(5).to });
    expect(foldOf(view, 3)).toBeNull();
    expect(foldOf(view, 4)).toBeNull();
    expect(parent.querySelector(".cm-foldGutter")).not.toBeNull();
    view.dispatch({ selection: { anchor: view.state.doc.line(2).from } });
    expect(foldCode(view)).toBe(true);
    expect(parent.querySelector(".cm-foldPlaceholder")).not.toBeNull();
  });

  it("highlights the line the cursor is on", () => {
    const { parent, content } = mount("graph TD\n  A --> B");
    const view = EditorView.findFromDOM(content)!;
    view.dispatch({ selection: { anchor: view.state.doc.line(2).from } });
    expect(parent.querySelector(".cm-activeLine")?.textContent).toBe("  A --> B");
    expect(parent.querySelector(".cm-lineNumbers .cm-activeLineGutter")?.textContent).toBe("2");
  });
});
