// @vitest-environment jsdom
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
});
