// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { flushSync } from "svelte";
import { menus, modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { SvelteSet } from "svelte/reactivity";
import FileList from "../../../src/ui/components/FileList.svelte";
import { click, render } from "../../support/svelte";
import { makeApp } from "../../support/vault";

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

describe("FileList icons and renaming", () => {
  const base = {
    heading: "Diagrams", noun: "diagram", kind: "diagram", active: null, folders: ["A", "B"], closed: new SvelteSet<string>(),
    items: [{ fileName: "top.mmd", title: "Top" }, { fileName: "A/in.mmd", title: "In A" }],
    onopen: vi.fn(), onnew: vi.fn(),
  };
  const icons = (el: Element) => [...el.querySelectorAll("[data-icon]")].map((icon) => icon.getAttribute("data-icon"));

  it("puts an icon before each item, the one the list is given", () => {
    const target = render(FileList, { ...base, itemIcon: "workflow" });
    const rows = [...target.querySelectorAll(".ac-diagram-row")];
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(icons(row.querySelector(".ac-item-icon")!)).toEqual(["workflow"]);
  });

  it("shows no item icon when none is given", () => {
    const target = render(FileList, base);
    expect(target.querySelector(".ac-item-icon")).toBeNull();
  });

  it("puts a folder icon before each folder's name, open or closed", () => {
    const closed = new SvelteSet<string>(["B"]);
    const target = render(FileList, { ...base, closed });
    const iconOf = (label: string) => icons(target.querySelector(`.ac-folder[aria-label='${label}'] .ac-folder-icon`)!);
    expect(iconOf("A")).toEqual(["folder-open"]);
    expect(iconOf("B")).toEqual(["folder"]);
    click(target.querySelector<HTMLButtonElement>(".ac-folder[aria-label='B'] .ac-folder-toggle")!);
    expect(iconOf("B")).toEqual(["folder-open"]);
  });

  it("offers a rename button on each folder when it can be renamed, giving the folder's path", () => {
    const onrenamefolder = vi.fn();
    const target = render(FileList, { ...base, folders: ["A", "A/inner"], onrenamefolder });
    const buttons = [...target.querySelectorAll<HTMLButtonElement>(".ac-folder-rename")];
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["Rename A", "Rename A / inner"]);
    click(buttons[1]);
    expect(onrenamefolder).toHaveBeenCalledWith("A/inner");
    click(buttons[0]);
    expect(onrenamefolder).toHaveBeenLastCalledWith("A");
  });

  it("offers a delete button on each folder when it can be deleted, giving the folder's path", () => {
    const ondeletefolder = vi.fn();
    const target = render(FileList, { ...base, folders: ["A", "A/inner"], ondeletefolder });
    const buttons = [...target.querySelectorAll<HTMLButtonElement>(".ac-folder-delete")];
    expect(buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["Delete A", "Delete A / inner"]);
    click(buttons[1]);
    expect(ondeletefolder).toHaveBeenCalledWith("A/inner");
    expect(render(FileList, base).querySelector(".ac-folder-delete")).toBeNull();
  });

  it("has no rename button without a way to rename", () => {
    expect(render(FileList, base).querySelector(".ac-folder-rename")).toBeNull();
  });
});

describe("FileList as a file explorer", () => {
  const props = {
    heading: "Diagrams", noun: "diagram", kind: "diagram", active: "A/in.mmd", closed: new SvelteSet<string>(), folders: ["A"], itemIcon: "workflow",
    items: [{ fileName: "top.mmd", title: "A very long diagram title", detail: "Mermaid" }, { fileName: "A/in.mmd", title: "In A", detail: "PlantUML" }],
    onopen: vi.fn(), onnew: vi.fn(), onnewfolder: vi.fn(), onrenamefolder: vi.fn(), onmove: vi.fn(),
  };
  const icon = (el: Element | null) => el?.querySelector("[data-icon]")?.getAttribute("data-icon");

  it("is marked as an explorer, so the notes list that shares its classes is left alone", () => {
    expect(render(FileList, props).querySelector("aside")!.classList.contains("ac-explorer")).toBe(true);
  });

  it("has icon buttons for a new item, a new folder and collapsing, each named for screen readers", () => {
    const target = render(FileList, props);
    const header = target.querySelector(".ac-file-list-header")!;
    expect(icon(header.querySelector(".ac-new-diagram"))).toBe("file-plus");
    expect(header.querySelector(".ac-new-diagram")!.getAttribute("aria-label")).toBe("New diagram");
    expect(icon(header.querySelector(".ac-new-folder"))).toBe("folder-plus");
    expect(icon(header.querySelector("[aria-label='Collapse diagram list']"))).toBe("chevrons-left");
    click(header.querySelector<HTMLButtonElement>("[aria-label='Collapse diagram list']")!);
    expect(icon(target.querySelector("[aria-label='Expand diagram list']"))).toBe("chevrons-right");
  });

  it("shows each item on one line: its title, and its kind beside it, with both in the tooltip", () => {
    const target = render(FileList, props);
    const rows = [...target.querySelectorAll<HTMLElement>(".ac-diagram-row")];
    // A folder's items come before the top level's, as the folders do.
    expect(rows.map((row) => row.querySelector(".ac-file-title")!.textContent)).toEqual(["In A", "A very long diagram title"]);
    expect(rows.map((row) => row.querySelector(".ac-style-text > .ac-muted")!.textContent)).toEqual(["PlantUML", "Mermaid"]);
    expect(rows.map((row) => row.getAttribute("title"))).toEqual(["In A (PlantUML)", "A very long diagram title (Mermaid)"]);
  });

  it("marks the open item, and names a folder in full in its tooltip", () => {
    const target = render(FileList, props);
    expect([...target.querySelectorAll(".ac-diagram-row")].map((row) => row.classList.contains("is-active"))).toEqual([true, false]);
    expect(target.querySelector(".ac-folder-toggle")!.getAttribute("title")).toBe("A");
  });

  it("gives an item without a kind a plain tooltip", () => {
    const target = render(FileList, { ...props, items: [{ fileName: "x.tldr", title: "Plain" }] });
    expect(target.querySelector(".ac-diagram-row")!.getAttribute("title")).toBe("Plain");
    expect(target.querySelector(".ac-style-text > .ac-muted")).toBeNull();
  });

  it("keeps the files of a list, and of each folder, as sibling buttons, which is what the striping in the styles counts", () => {
    const target = render(FileList, { ...props, items: [...props.items, { fileName: "z.mmd", title: "Z" }, { fileName: "A/b.mmd", title: "B in A" }] });
    const top = [...target.querySelectorAll(".ac-diagram-row")].filter((row) => row.parentElement === target.querySelector("aside"));
    const inA = [...target.querySelectorAll(".ac-folder-contents > .ac-diagram-row")];
    expect(top).toHaveLength(2);
    expect(inA).toHaveLength(2);
    for (const row of [...top, ...inA]) expect(row.tagName).toBe("BUTTON");
  });
});

describe("FileList context menus", () => {
  const props = { heading: "Sketches", noun: "sketch", kind: "sketch", active: null, folders: ["A"], items: [{ fileName: "A/x.tldr", title: "X" }, { fileName: "y.tldr", title: "Y" }], onopen: vi.fn(), onnew: vi.fn() };
  const contextmenu = (el: Element) => {
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 30, clientY: 40 });
    el.dispatchEvent(event);
    flushSync();
    return event;
  };

  it("opens a menu with Rename and Delete under the mouse when an item is right-clicked", () => {
    resetObsidianStandIn();
    const onrenameitem = vi.fn();
    const ondeleteitem = vi.fn();
    const onopen = vi.fn();
    const target = render(FileList, { ...props, onopen, onrenameitem, ondeleteitem });
    const row = [...target.querySelectorAll<HTMLElement>(".ac-sketch-row")].find((r) => r.textContent?.includes("Y"))!;
    expect(contextmenu(row).defaultPrevented).toBe(true);
    const menu = menus.at(-1)!;
    expect(menu.titles).toEqual(["Rename…", "Delete sketch…"]);
    expect(menu.position).toEqual({ x: 30, y: 40 });
    expect(menu.items.map((i) => [i.icon, i.warning])).toEqual([["pencil", false], ["trash-2", true]]);
    expect(onopen).not.toHaveBeenCalled();
    menu.choose("Rename…");
    expect(onrenameitem).toHaveBeenCalledWith("y.tldr");
    contextmenu(row);
    menus.at(-1)!.choose("Delete sketch…");
    expect(ondeleteitem).toHaveBeenCalledWith("y.tldr");
  });

  it("moves an item to a folder from its menu, so reorganising does not need a drag", async () => {
    resetObsidianStandIn();
    const onmove = vi.fn();
    const { app } = makeApp();
    const target = render(FileList, { ...props, folders: ["A", "B"], onmove, app });
    const row = [...target.querySelectorAll<HTMLElement>(".ac-sketch-row")].find((r) => r.textContent?.includes("Y"))!;
    contextmenu(row);
    expect(menus.at(-1)!.titles).toEqual(["Move to…"]);
    menus.at(-1)!.choose("Move to…");
    expect(modals.at(-1)!.titleEl.textContent).toBe("Move sketch");
    expect([...settingNamed("Move to").dropdowns[0].options.keys()]).toEqual(["", "A", "B"]);
    settingNamed("Move to").dropdowns[0].change("B");
    await settingNamed("Move").buttons[0].click();
    expect(onmove).toHaveBeenCalledWith("y.tldr", "B");
    expect(modals.at(-1)!.isOpen).toBe(false);
  });

  it("offers the top level, and not its own folder, for an item that is in a folder, and no Move without folders", () => {
    resetObsidianStandIn();
    const { app } = makeApp();
    const target = render(FileList, { ...props, folders: ["A", "B"], onmove: vi.fn(), app });
    contextmenu(target.querySelector(".ac-sketch-row")!);
    // The row listed first is the one in folder A (a folder's items come before the top level's).
    menus.at(-1)!.choose("Move to…");
    expect([...settingNamed("Move to").dropdowns[0].options.keys()]).toEqual(["", "B"]);
    resetObsidianStandIn();
    const flat = render(FileList, { ...props, folders: [], items: [{ fileName: "y.tldr", title: "Y" }], onmove: vi.fn(), app });
    expect(contextmenu(flat.querySelector(".ac-sketch-row")!).defaultPrevented).toBe(false);
  });

  it("opens a menu with Rename and Delete folder when a folder is right-clicked, even over its buttons", () => {
    resetObsidianStandIn();
    const onrenamefolder = vi.fn();
    const ondeletefolder = vi.fn();
    const target = render(FileList, { ...props, onrenamefolder, ondeletefolder });
    contextmenu(target.querySelector(".ac-folder-new")!);
    const menu = menus.at(-1)!;
    expect(menu.titles).toEqual(["Rename…", "Delete folder…"]);
    menu.choose("Rename…");
    expect(onrenamefolder).toHaveBeenCalledWith("A");
    contextmenu(target.querySelector(".ac-folder-toggle")!);
    menus.at(-1)!.choose("Delete folder…");
    expect(ondeletefolder).toHaveBeenCalledWith("A");
  });

  it("offers only what the list can do, and no menu at all when it can do nothing", () => {
    resetObsidianStandIn();
    const target = render(FileList, { ...props, onrenameitem: vi.fn() });
    contextmenu(target.querySelector(".ac-sketch-row")!);
    expect(menus.at(-1)!.titles).toEqual(["Rename…"]);
    resetObsidianStandIn();
    const bare = render(FileList, props);
    const event = contextmenu(bare.querySelector(".ac-sketch-row")!);
    expect(event.defaultPrevented).toBe(false);
    contextmenu(bare.querySelector(".ac-folder-toggle")!);
    expect(menus).toHaveLength(0);
  });

  it("makes a folder inside the one right-clicked, and from the header at the top level", () => {
    resetObsidianStandIn();
    const onnewfolder = vi.fn();
    const target = render(FileList, { ...props, folders: ["A", "A/inner"], items: [], onnewfolder, onrenamefolder: vi.fn(), ondeletefolder: vi.fn() });
    contextmenu(target.querySelector(".ac-folder[aria-label='A / inner'] .ac-folder-toggle")!);
    const menu = menus.at(-1)!;
    expect(menu.titles).toEqual(["New folder…", "Rename…", "Delete folder…"]);
    expect(menu.items[0].icon).toBe("folder-plus");
    menu.choose("New folder…");
    expect(onnewfolder).toHaveBeenCalledWith("A/inner");
    click(target.querySelector<HTMLButtonElement>(".ac-new-folder")!);
    expect(onnewfolder).toHaveBeenLastCalledWith("");
  });

  it("a nested folder's menu is its own, not its parent's", () => {
    resetObsidianStandIn();
    const ondeletefolder = vi.fn();
    const target = render(FileList, { ...props, folders: ["A", "A/inner"], items: [], ondeletefolder });
    contextmenu(target.querySelector(".ac-folder[aria-label='A / inner'] .ac-folder-toggle")!);
    expect(menus).toHaveLength(1);
    menus[0].choose("Delete folder…");
    expect(ondeletefolder).toHaveBeenCalledWith("A/inner");
  });
});
