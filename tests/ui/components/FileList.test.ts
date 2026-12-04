// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { flushSync } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import FileList from "../../../src/ui/components/FileList.svelte";
import { click, render } from "../../support/svelte";

const items = [{ fileName: "a.tldr", title: "A" }, { fileName: "a.tldr", title: "A again" }];

describe("FileList", () => {
  it("lists items (tolerating duplicate names), opens, creates and collapses", () => {
    const onopen = vi.fn();
    const onnew = vi.fn();
    const target = render(FileList, { heading: "Sketches", noun: "sketch", kind: "sketch", items, active: "a.tldr", onopen, onnew });
    expect(target.querySelector("strong")?.textContent).toBe("Sketches");
    const rows = target.querySelectorAll<HTMLButtonElement>(".ac-sketch-row");
    expect(rows).toHaveLength(2);
    click(rows[1]);
    expect(onopen).toHaveBeenCalledWith("a.tldr");
    click(target.querySelector<HTMLButtonElement>(".ac-new-sketch")!);
    expect(onnew).toHaveBeenCalled();
    click(target.querySelector<HTMLButtonElement>("[aria-label='Collapse sketch list']")!);
    expect(target.querySelector(".ac-sketch-row")).toBeNull();
    click(target.querySelector<HTMLButtonElement>("[aria-label='Expand sketch list']")!);
    expect(target.querySelector(".ac-sketch-row")).not.toBeNull();
  });

  it("shows the empty text", () => {
    const target = render(FileList, { heading: "Sketches", noun: "sketch", kind: "sketch", items: [], active: null, empty: "No sketches", onopen: vi.fn(), onnew: vi.fn() });
    expect(target.textContent).toContain("No sketches");
  });

  it("shows an item's badge next to its title", () => {
    const target = render(FileList, {
      heading: "Sketches", noun: "sketch", kind: "sketch", active: null, onopen: () => {}, onnew: () => {},
      items: [{ fileName: "a.tldr", title: "A" }, { fileName: "m.excalidraw.md", title: "M", badge: "Excalidraw" }],
    });
    const rows = [...target.querySelectorAll(".ac-sketch-row")];
    expect(rows[0].querySelector(".ac-file-badge")).toBeNull();
    expect(rows[1].querySelector(".ac-file-badge")?.textContent).toBe("Excalidraw");
  });
});

describe("FileList folders", () => {
  function setup(active: string | null = null) {
    const closed = new SvelteSet<string>();
    const props = {
      heading: "Sketches", noun: "sketch", kind: "sketch", active, closed, empty: "No sketches",
      folders: ["A", "A/inner", "B"],
      items: [{ fileName: "top.tldr", title: "Top" }, { fileName: "A/in-a.tldr", title: "In A" }],
      onopen: vi.fn(), onnew: vi.fn(), onnewfolder: vi.fn(), onmove: vi.fn(),
    };
    const target = render(FileList, props);
    const folder = (label: string) => target.querySelector<HTMLElement>(`.ac-folder[aria-label='${label}']`)!;
    const row = (title: string) => [...target.querySelectorAll<HTMLButtonElement>(".ac-sketch-row")].find((r) => r.textContent?.trim() === title)!;
    return { ...props, target, folder, row };
  }

  function drag(el: Element, type: string): Event {
    const event = new Event(type, { bubbles: true, cancelable: true });
    el.dispatchEvent(event);
    flushSync();
    return event;
  }

  it("nests items in their folders, and shows empty folders", () => {
    const { target, folder, row } = setup();
    expect(folder("A").contains(row("In A"))).toBe(true);
    expect(folder("A").contains(row("Top"))).toBe(false);
    expect(folder("A").contains(folder("A / inner"))).toBe(true);
    expect(folder("B").textContent).toContain("Empty");
    expect(target.textContent).not.toContain("No sketches");
  });

  it("closes and opens a folder, remembering it in the caller's set", () => {
    const { closed, folder } = setup();
    const toggle = () => folder("A").querySelector<HTMLButtonElement>(".ac-folder-toggle")!;
    click(toggle());
    expect(toggle().getAttribute("aria-expanded")).toBe("false");
    expect(folder("A").querySelector(".ac-sketch-row")).toBeNull();
    expect([...closed]).toEqual(["A"]);
    click(toggle());
    expect(folder("A").querySelector(".ac-sketch-row")).not.toBeNull();
  });

  it("creates at the top level, in a folder, and a new folder", () => {
    const { target, onnew, onnewfolder } = setup();
    click(target.querySelector(".ac-new-sketch")!);
    expect(onnew).toHaveBeenLastCalledWith("");
    click(target.querySelector("[aria-label='New sketch in A / inner']")!);
    expect(onnew).toHaveBeenLastCalledWith("A/inner");
    click(target.querySelector("[aria-label='New folder']")!);
    expect(onnewfolder).toHaveBeenCalled();
  });

  it("moves a dragged item onto a folder, including a closed one", () => {
    const { target, folder, row, onmove, closed } = setup();
    click(folder("B").querySelector(".ac-folder-toggle")!);
    expect(row("Top").draggable).toBe(true);
    drag(row("Top"), "dragstart");
    expect(drag(folder("B").querySelector(".ac-folder-toggle")!, "dragover").defaultPrevented).toBe(true);
    expect(folder("B").classList.contains("is-drop-target")).toBe(true);
    drag(folder("B").querySelector(".ac-folder-toggle")!, "drop");
    expect(onmove).toHaveBeenCalledWith("top.tldr", "B");
    expect(closed.has("B")).toBe(false);
    expect(target.querySelector(".is-drop-target, .is-dragging")).toBeNull();
  });

  it("drops onto the innermost folder only", () => {
    const { folder, row, onmove } = setup();
    drag(row("In A"), "dragstart");
    drag(folder("A / inner"), "dragover");
    expect(folder("A").classList.contains("is-drop-target")).toBe(false);
    drag(folder("A / inner"), "drop");
    expect(onmove.mock.calls).toEqual([["A/in-a.tldr", "A/inner"]]);
  });

  it("moves an item out to the top level, by the strip or anywhere else in the list", () => {
    const { target, row, onmove } = setup();
    expect(target.querySelector(".ac-drop-top")).toBeNull();
    drag(row("In A"), "dragstart");
    const strip = target.querySelector(".ac-drop-top")!;
    drag(strip, "dragover");
    expect(target.querySelector(".ac-file-list")!.classList.contains("is-drop-target")).toBe(true);
    drag(strip, "drop");
    drag(row("In A"), "dragstart");
    drag(row("Top"), "drop");
    expect(onmove.mock.calls).toEqual([["A/in-a.tldr", ""], ["A/in-a.tldr", ""]]);
  });

  it("refuses a drop where the item already is, and drags it did not start", () => {
    const { target, folder, row, onmove } = setup();
    expect(drag(folder("B"), "dragover").defaultPrevented).toBe(false);
    drag(folder("B"), "drop");
    drag(row("In A"), "dragstart");
    expect(drag(folder("A"), "dragover").defaultPrevented).toBe(false);
    expect(target.querySelector(".is-drop-target")).toBeNull();
    drag(folder("A"), "drop");
    drag(row("In A"), "dragend");
    expect(target.querySelector(".ac-drop-top, .is-dragging")).toBeNull();
    expect(onmove).not.toHaveBeenCalled();
  });

  it("opens the folders around the active item", () => {
    const closed = new SvelteSet(["A", "A/inner", "B"]);
    render(FileList, { heading: "S", noun: "sketch", kind: "sketch", closed, folders: ["A", "A/inner", "B"], items: [{ fileName: "A/inner/x.tldr", title: "X" }], active: "A/inner/x.tldr", onopen: vi.fn(), onnew: vi.fn() });
    expect([...closed]).toEqual(["B"]);
  });
});
