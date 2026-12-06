// @vitest-environment jsdom
import { undo } from "@codemirror/commands";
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
});
