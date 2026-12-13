// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushSync } from "svelte";
import { menus, modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { SvelteSet } from "svelte/reactivity";
import FileList from "../../../src/ui/components/FileList.svelte";
import { click, render as mount } from "../../support/svelte";
import { realUiPorts } from "../../support/real-ui-ports";
import { makeApp } from "../../support/vault";

/** The list over the real dialogs and menus of the fake app, since its tests drive them through the list. */
const render = (component: Parameters<typeof mount>[0], props: Record<string, unknown>) => mount(component, props, realUiPorts(makeApp()));

beforeEach(() => resetObsidianStandIn());

const icons = (el: Element) => [...el.querySelectorAll("[data-icon]")].map((icon) => icon.getAttribute("data-icon"));
const icon = (el: Element | null) => el?.querySelector("[data-icon]")?.getAttribute("data-icon");

describe("The file list", () => {
  const items = [{ fileName: "a.tldr", title: "A" }, { fileName: "a.tldr", title: "A again" }];
  const listed = () => {
    const onopen = vi.fn();
    const onnew = vi.fn();
    const target = render(FileList, { heading: "Sketches", noun: "sketch", kind: "sketch", items, active: "a.tldr", onopen, onnew });
    return { target, onopen, onnew, rows: () => target.querySelectorAll<HTMLButtonElement>(".ac-sketch-row") };
  };

  describe("when it lists items", () => {
    it("shows its heading", () => {
      expect(listed().target.querySelector("strong")?.textContent).toBe("Sketches");
    });

    it("tolerates duplicate names", () => {
      expect(listed().rows()).toHaveLength(2);
    });

    it("opens an item", () => {
      const { rows, onopen } = listed();
      click(rows()[1]);
      expect(onopen).toHaveBeenCalledWith("a.tldr");
    });

    it("creates a new item", () => {
      const { target, onnew } = listed();
      click(target.querySelector<HTMLButtonElement>(".ac-new-sketch")!);
      expect(onnew).toHaveBeenCalled();
    });
  });

  describe("when it is collapsed", () => {
    const collapsed = () => {
      const world = listed();
      click(world.target.querySelector<HTMLButtonElement>("[aria-label='Collapse sketch list']")!);
      return world;
    };

    it("hides the items", () => {
      expect(collapsed().target.querySelector(".ac-sketch-row")).toBeNull();
    });

    it("shows them again when expanded", () => {
      const { target } = collapsed();
      click(target.querySelector<HTMLButtonElement>("[aria-label='Expand sketch list']")!);
      expect(target.querySelector(".ac-sketch-row")).not.toBeNull();
    });
  });

  describe("when there are no items", () => {
    it("shows the empty text", () => {
      const target = render(FileList, { heading: "Sketches", noun: "sketch", kind: "sketch", items: [], active: null, empty: "No sketches", onopen: vi.fn(), onnew: vi.fn() });
      expect(target.textContent).toContain("No sketches");
    });
  });
});

describe("The file list's folders", () => {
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

  describe("when items are nested", () => {
    it("puts an item in its folder", () => {
      const { folder, row } = setup();
      expect(folder("A").contains(row("In A"))).toBe(true);
    });

    it("keeps other items out of it", () => {
      const { folder, row } = setup();
      expect(folder("A").contains(row("Top"))).toBe(false);
    });

    it("puts a folder in its parent", () => {
      const { folder } = setup();
      expect(folder("A").contains(folder("A / inner"))).toBe(true);
    });

    it("shows an empty folder as empty", () => {
      expect(setup().folder("B").textContent).toContain("Empty");
    });

    it("does not show the empty text when there are folders and items", () => {
      expect(setup().target.textContent).not.toContain("No sketches");
    });
  });

  describe("when a folder is closed", () => {
    const closedA = () => {
      const world = setup();
      const toggle = () => world.folder("A").querySelector<HTMLButtonElement>(".ac-folder-toggle")!;
      click(toggle());
      return { ...world, toggle };
    };

    it("says so", () => {
      expect(closedA().toggle().getAttribute("aria-expanded")).toBe("false");
    });

    it("hides its items", () => {
      expect(closedA().folder("A").querySelector(".ac-sketch-row")).toBeNull();
    });

    it("is remembered in the caller's set", () => {
      expect([...closedA().closed]).toEqual(["A"]);
    });

    it("shows its items again when opened", () => {
      const { toggle, folder } = closedA();
      click(toggle());
      expect(folder("A").querySelector(".ac-sketch-row")).not.toBeNull();
    });
  });

  describe("when something is created", () => {
    it("creates at the top level", () => {
      const { target, onnew } = setup();
      click(target.querySelector(".ac-new-sketch")!);
      expect(onnew).toHaveBeenLastCalledWith("");
    });

    it("creates in a folder", () => {
      const { target, onnew } = setup();
      click(target.querySelector("[aria-label='New sketch in A / inner']")!);
      expect(onnew).toHaveBeenLastCalledWith("A/inner");
    });

    it("creates a new folder", () => {
      const { target, onnewfolder } = setup();
      click(target.querySelector("[aria-label='New folder']")!);
      expect(onnewfolder).toHaveBeenCalled();
    });
  });

  describe("when an item is dragged onto a closed folder", () => {
    const dropped = () => {
      const world = setup();
      click(world.folder("B").querySelector(".ac-folder-toggle")!);
      const toggle = world.folder("B").querySelector(".ac-folder-toggle")!;
      drag(world.row("Top"), "dragstart");
      return { ...world, toggle, over: () => drag(toggle, "dragover"), drop: () => drag(toggle, "drop") };
    };

    it("can be dragged", () => {
      expect(setup().row("Top").draggable).toBe(true);
    });

    it("accepts the drag over it", () => {
      expect(dropped().over().defaultPrevented).toBe(true);
    });

    it("marks it as the drop target", () => {
      const { over, folder } = dropped();
      over();
      expect(folder("B").classList.contains("is-drop-target")).toBe(true);
    });

    it("moves the item to it", () => {
      const { drop, onmove } = dropped();
      drop();
      expect(onmove).toHaveBeenCalledWith("top.tldr", "B");
    });

    it("opens it", () => {
      const { drop, closed } = dropped();
      drop();
      expect(closed.has("B")).toBe(false);
    });

    it("clears the drag marks", () => {
      const { drop, target } = dropped();
      drop();
      expect(target.querySelector(".is-drop-target, .is-dragging")).toBeNull();
    });
  });

  describe("when an item is dropped on a nested folder", () => {
    const dragged = () => {
      const world = setup();
      drag(world.row("In A"), "dragstart");
      drag(world.folder("A / inner"), "dragover");
      return world;
    };

    it("does not mark the outer folder", () => {
      expect(dragged().folder("A").classList.contains("is-drop-target")).toBe(false);
    });

    it("moves it into the innermost folder only", () => {
      const { folder, onmove } = dragged();
      drag(folder("A / inner"), "drop");
      expect(onmove.mock.calls).toEqual([["A/in-a.tldr", "A/inner"]]);
    });
  });

  describe("moving an item out to the top level", () => {
    it("offers no top strip until a drag starts", () => {
      expect(setup().target.querySelector(".ac-drop-top")).toBeNull();
    });

    it("marks the list as the target over the strip", () => {
      const { target, row } = setup();
      drag(row("In A"), "dragstart");
      drag(target.querySelector(".ac-drop-top")!, "dragover");
      expect(target.querySelector(".ac-file-list")!.classList.contains("is-drop-target")).toBe(true);
    });

    it("moves it when dropped on the strip", () => {
      const { target, row, onmove } = setup();
      drag(row("In A"), "dragstart");
      drag(target.querySelector(".ac-drop-top")!, "drop");
      expect(onmove.mock.calls).toEqual([["A/in-a.tldr", ""]]);
    });

    it("moves it when dropped anywhere else in the list", () => {
      const { row, onmove } = setup();
      drag(row("In A"), "dragstart");
      drag(row("Top"), "drop");
      expect(onmove.mock.calls).toEqual([["A/in-a.tldr", ""]]);
    });
  });

  describe("when a drop would not move the item", () => {
    it("refuses a drag it did not start", () => {
      const { folder } = setup();
      expect(drag(folder("B"), "dragover").defaultPrevented).toBe(false);
    });

    it("does not move on a drop it did not start", () => {
      const { folder, onmove } = setup();
      drag(folder("B"), "drop");
      expect(onmove).not.toHaveBeenCalled();
    });

    describe("because the item is already there", () => {
      const dragged = () => {
        const world = setup();
        drag(world.row("In A"), "dragstart");
        return world;
      };

      it("refuses the drag over its folder", () => {
        const { folder } = dragged();
        expect(drag(folder("A"), "dragover").defaultPrevented).toBe(false);
      });

      it("does not mark it as a target", () => {
        const { folder, target } = dragged();
        drag(folder("A"), "dragover");
        expect(target.querySelector(".is-drop-target")).toBeNull();
      });

      it("does not move it", () => {
        const { folder, onmove } = dragged();
        drag(folder("A"), "drop");
        expect(onmove).not.toHaveBeenCalled();
      });

      it("clears the drag marks when the drag ends", () => {
        const { row, target } = dragged();
        drag(row("In A"), "dragend");
        expect(target.querySelector(".ac-drop-top, .is-dragging")).toBeNull();
      });
    });
  });

  describe("when the active item is in a closed folder", () => {
    it("opens the folders around it, and no others", () => {
      const closed = new SvelteSet(["A", "A/inner", "B"]);
      render(FileList, { heading: "S", noun: "sketch", kind: "sketch", closed, folders: ["A", "A/inner", "B"], items: [{ fileName: "A/inner/x.tldr", title: "X" }], active: "A/inner/x.tldr", onopen: vi.fn(), onnew: vi.fn() });
      expect([...closed]).toEqual(["B"]);
    });
  });
});

describe("The file list's icons and renaming", () => {
  const base = () => ({
    heading: "Diagrams", noun: "diagram", kind: "diagram", active: null, folders: ["A", "B"], closed: new SvelteSet<string>(),
    items: [{ fileName: "top.mmd", title: "Top" }, { fileName: "A/in.mmd", title: "In A" }],
    onopen: vi.fn(), onnew: vi.fn(),
  });

  describe("when the list is given an item icon", () => {
    const rows = () => [...render(FileList, { ...base(), itemIcon: "workflow" }).querySelectorAll(".ac-diagram-row")];

    it("lists both items", () => {
      expect(rows()).toHaveLength(2);
    });

    it("puts the icon before each item", () => {
      expect(rows().map((row) => icons(row.querySelector(".ac-item-icon")!))).toEqual([["workflow"], ["workflow"]]);
    });
  });

  describe("when it is given none", () => {
    it("shows no item icon", () => {
      expect(render(FileList, base()).querySelector(".ac-item-icon")).toBeNull();
    });
  });

  describe("a folder's icon", () => {
    const listed = () => {
      const target = render(FileList, { ...base(), closed: new SvelteSet<string>(["B"]) });
      return { target, iconOf: (label: string) => icons(target.querySelector(`.ac-folder[aria-label='${label}'] .ac-folder-icon`)!) };
    };

    it("is open for an open folder", () => {
      expect(listed().iconOf("A")).toEqual(["folder-open"]);
    });

    it("is closed for a closed folder", () => {
      expect(listed().iconOf("B")).toEqual(["folder"]);
    });

    it("changes when the folder is opened", () => {
      const { target, iconOf } = listed();
      click(target.querySelector<HTMLButtonElement>(".ac-folder[aria-label='B'] .ac-folder-toggle")!);
      expect(iconOf("B")).toEqual(["folder-open"]);
    });
  });

  describe("when folders can be renamed", () => {
    const renameable = () => {
      const onrenamefolder = vi.fn();
      const target = render(FileList, { ...base(), folders: ["A", "A/inner"], onrenamefolder });
      return { onrenamefolder, buttons: [...target.querySelectorAll<HTMLButtonElement>(".ac-folder-rename")] };
    };

    it("offers a rename button on each, named for it", () => {
      expect(renameable().buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["Rename A", "Rename A / inner"]);
    });

    it("gives the folder's path for a nested one", () => {
      const { buttons, onrenamefolder } = renameable();
      click(buttons[1]);
      expect(onrenamefolder).toHaveBeenCalledWith("A/inner");
    });

    it("gives the folder's path for a top-level one", () => {
      const { buttons, onrenamefolder } = renameable();
      click(buttons[0]);
      expect(onrenamefolder).toHaveBeenCalledWith("A");
    });
  });

  describe("when folders cannot be renamed", () => {
    it("offers no rename button", () => {
      expect(render(FileList, base()).querySelector(".ac-folder-rename")).toBeNull();
    });
  });

  describe("when folders can be deleted", () => {
    const deletable = () => {
      const ondeletefolder = vi.fn();
      const target = render(FileList, { ...base(), folders: ["A", "A/inner"], ondeletefolder });
      return { ondeletefolder, buttons: [...target.querySelectorAll<HTMLButtonElement>(".ac-folder-delete")] };
    };

    it("offers a delete button on each, named for it", () => {
      expect(deletable().buttons.map((b) => b.getAttribute("aria-label"))).toEqual(["Delete A", "Delete A / inner"]);
    });

    it("gives the folder's path", () => {
      const { buttons, ondeletefolder } = deletable();
      click(buttons[1]);
      expect(ondeletefolder).toHaveBeenCalledWith("A/inner");
    });
  });

  describe("when folders cannot be deleted", () => {
    it("offers no delete button", () => {
      expect(render(FileList, base()).querySelector(".ac-folder-delete")).toBeNull();
    });
  });
});

describe("The file list as a file explorer", () => {
  const props = () => ({
    heading: "Diagrams", noun: "diagram", kind: "diagram", active: "A/in.mmd", closed: new SvelteSet<string>(), folders: ["A"], itemIcon: "workflow",
    items: [{ fileName: "top.mmd", title: "A very long diagram title", detail: "Mermaid" }, { fileName: "A/in.mmd", title: "In A", detail: "PlantUML" }],
    onopen: vi.fn(), onnew: vi.fn(), onnewfolder: vi.fn(), onrenamefolder: vi.fn(), onmove: vi.fn(),
  });
  const rowsOf = (target: HTMLElement) => [...target.querySelectorAll<HTMLElement>(".ac-diagram-row")];

  it("is marked as an explorer, so the notes list that shares its classes is left alone", () => {
    expect(render(FileList, props()).querySelector("aside")!.classList.contains("ac-explorer")).toBe(true);
  });

  describe("the header's icon buttons", () => {
    const header = () => render(FileList, props()).querySelector(".ac-file-list-header")!;

    it("has a file-plus icon for a new item", () => {
      expect(icon(header().querySelector(".ac-new-diagram"))).toBe("file-plus");
    });

    it("names the new item button for screen readers", () => {
      expect(header().querySelector(".ac-new-diagram")!.getAttribute("aria-label")).toBe("New diagram");
    });

    it("has a folder-plus icon for a new folder", () => {
      expect(icon(header().querySelector(".ac-new-folder"))).toBe("folder-plus");
    });

    it("has a chevrons-left icon for collapsing", () => {
      expect(icon(header().querySelector("[aria-label='Collapse diagram list']"))).toBe("chevrons-left");
    });

    it("has a chevrons-right icon for expanding once collapsed", () => {
      const target = render(FileList, props());
      click(target.querySelector<HTMLButtonElement>("[aria-label='Collapse diagram list']")!);
      expect(icon(target.querySelector("[aria-label='Expand diagram list']"))).toBe("chevrons-right");
    });
  });

  describe("each item", () => {
    const rows = () => rowsOf(render(FileList, props()));

    it("comes after the folders' items, as the folders do", () => {
      expect(rows().map((row) => row.querySelector(".ac-file-title")!.textContent)).toEqual(["In A", "A very long diagram title"]);
    });

    it("shows its kind beside the title", () => {
      expect(rows().map((row) => row.querySelector(".ac-style-text > .ac-muted")!.textContent)).toEqual(["PlantUML", "Mermaid"]);
    });

    it("has the title and kind in its tooltip", () => {
      expect(rows().map((row) => row.getAttribute("title"))).toEqual(["In A (PlantUML)", "A very long diagram title (Mermaid)"]);
    });

    it("marks the open one", () => {
      expect(rows().map((row) => row.classList.contains("is-active"))).toEqual([true, false]);
    });
  });

  describe("a folder", () => {
    it("is named in full in its tooltip", () => {
      expect(render(FileList, props()).querySelector(".ac-folder-toggle")!.getAttribute("title")).toBe("A");
    });
  });

  describe("an item without a kind", () => {
    const plain = () => render(FileList, { ...props(), items: [{ fileName: "x.tldr", title: "Plain" }] });

    it("has a plain tooltip", () => {
      expect(plain().querySelector(".ac-diagram-row")!.getAttribute("title")).toBe("Plain");
    });

    it("shows no kind", () => {
      expect(plain().querySelector(".ac-style-text > .ac-muted")).toBeNull();
    });
  });

  describe("the files of a list and of each folder", () => {
    const listed = () => {
      const p = props();
      return render(FileList, { ...p, items: [...p.items, { fileName: "z.mmd", title: "Z" }, { fileName: "A/b.mmd", title: "B in A" }] });
    };

    it("are siblings at the top level, which is what the striping in the styles counts", () => {
      const target = listed();
      expect(rowsOf(target).filter((row) => row.parentElement === target.querySelector("aside"))).toHaveLength(2);
    });

    it("are siblings in a folder", () => {
      expect(listed().querySelectorAll(".ac-folder-contents > .ac-diagram-row")).toHaveLength(2);
    });

    it("are buttons", () => {
      expect(rowsOf(listed()).map((row) => row.tagName)).toEqual(["BUTTON", "BUTTON", "BUTTON", "BUTTON"]);
    });
  });
});

describe("The file list's context menus", () => {
  const props = () => ({ heading: "Sketches", noun: "sketch", kind: "sketch", active: null, folders: ["A"], items: [{ fileName: "A/x.tldr", title: "X" }, { fileName: "y.tldr", title: "Y" }], onopen: vi.fn(), onnew: vi.fn() });
  const contextmenu = (el: Element) => {
    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: 30, clientY: 40 });
    el.dispatchEvent(event);
    flushSync();
    return event;
  };
  const rowY = (target: HTMLElement) => [...target.querySelectorAll<HTMLElement>(".ac-sketch-row")].find((r) => r.textContent?.includes("Y"))!;

  describe("when an item is right-clicked", () => {
    const clicked = () => {
      const onrenameitem = vi.fn();
      const ondeleteitem = vi.fn();
      const onopen = vi.fn();
      const target = render(FileList, { ...props(), onopen, onrenameitem, ondeleteitem });
      const row = rowY(target);
      const event = contextmenu(row);
      return { row, event, onrenameitem, ondeleteitem, onopen, menu: menus.at(-1)! };
    };

    it("keeps the browser's own menu away", () => {
      expect(clicked().event.defaultPrevented).toBe(true);
    });

    it("offers Rename and Delete", () => {
      expect(clicked().menu.titles).toEqual(["Rename…", "Delete sketch…"]);
    });

    it("opens under the mouse", () => {
      expect(clicked().menu.position).toEqual({ x: 30, y: 40 });
    });

    it("marks Delete as a warning, with icons", () => {
      expect(clicked().menu.items.map((i) => [i.icon, i.warning])).toEqual([["pencil", false], ["trash-2", true]]);
    });

    it("does not open the item", () => {
      expect(clicked().onopen).not.toHaveBeenCalled();
    });

    it("renames the item", () => {
      const { menu, onrenameitem } = clicked();
      menu.choose("Rename…");
      expect(onrenameitem).toHaveBeenCalledWith("y.tldr");
    });

    it("deletes the item", () => {
      const { row, ondeleteitem } = clicked();
      contextmenu(row);
      menus.at(-1)!.choose("Delete sketch…");
      expect(ondeleteitem).toHaveBeenCalledWith("y.tldr");
    });
  });

  describe("when an item is moved from its menu", () => {
    const moving = async () => {
      const onmove = vi.fn();
      const target = render(FileList, { ...props(), folders: ["A", "B"], onmove });
      contextmenu(rowY(target));
      menus.at(-1)!.choose("Move to…");
      return { onmove };
    };

    it("offers Move to… alone", () => {
      const target = render(FileList, { ...props(), folders: ["A", "B"], onmove: vi.fn() });
      contextmenu(rowY(target));
      expect(menus.at(-1)!.titles).toEqual(["Move to…"]);
    });

    it("opens a Move sketch dialog", async () => {
      await moving();
      expect(modals.at(-1)!.titleEl.textContent).toBe("Move sketch");
    });

    it("offers the top level and every folder", async () => {
      await moving();
      expect([...settingNamed("Move to").dropdowns[0].options.keys()]).toEqual(["", "A", "B"]);
    });

    describe("and a folder is chosen", () => {
      const chosen = async () => {
        const world = await moving();
        settingNamed("Move to").dropdowns[0].change("B");
        await settingNamed("Move").buttons[0].click();
        return world;
      };

      it("moves the item there", async () => {
        expect((await chosen()).onmove).toHaveBeenCalledWith("y.tldr", "B");
      });

      it("closes the dialog", async () => {
        await chosen();
        expect(modals.at(-1)!.isOpen).toBe(false);
      });
    });
  });

  describe("when an item that is in a folder is moved", () => {
    it("offers the top level, and not its own folder", () => {
      const target = render(FileList, { ...props(), folders: ["A", "B"], onmove: vi.fn() });
      // The row listed first is the one in folder A (a folder's items come before the top level's).
      contextmenu(target.querySelector(".ac-sketch-row")!);
      menus.at(-1)!.choose("Move to…");
      expect([...settingNamed("Move to").dropdowns[0].options.keys()]).toEqual(["", "B"]);
    });
  });

  describe("when there are no folders", () => {
    it("offers no menu for an item", () => {
      const flat = render(FileList, { ...props(), folders: [], items: [{ fileName: "y.tldr", title: "Y" }], onmove: vi.fn() });
      expect(contextmenu(flat.querySelector(".ac-sketch-row")!).defaultPrevented).toBe(false);
    });
  });

  describe("when a folder is right-clicked", () => {
    const clicked = (over: string) => {
      const onrenamefolder = vi.fn();
      const ondeletefolder = vi.fn();
      const target = render(FileList, { ...props(), onrenamefolder, ondeletefolder });
      contextmenu(target.querySelector(over)!);
      return { onrenamefolder, ondeletefolder, menu: menus.at(-1)! };
    };

    it("offers Rename and Delete folder", () => {
      expect(clicked(".ac-folder-toggle").menu.titles).toEqual(["Rename…", "Delete folder…"]);
    });

    it("offers them over its buttons too", () => {
      expect(clicked(".ac-folder-new").menu.titles).toEqual(["Rename…", "Delete folder…"]);
    });

    it("renames the folder", () => {
      const { menu, onrenamefolder } = clicked(".ac-folder-new");
      menu.choose("Rename…");
      expect(onrenamefolder).toHaveBeenCalledWith("A");
    });

    it("deletes the folder", () => {
      const { menu, ondeletefolder } = clicked(".ac-folder-toggle");
      menu.choose("Delete folder…");
      expect(ondeletefolder).toHaveBeenCalledWith("A");
    });
  });

  describe("when the list can do only one thing", () => {
    it("offers only that", () => {
      const target = render(FileList, { ...props(), onrenameitem: vi.fn() });
      contextmenu(target.querySelector(".ac-sketch-row")!);
      expect(menus.at(-1)!.titles).toEqual(["Rename…"]);
    });
  });

  describe("when the list can do nothing", () => {
    it("leaves the browser's menu for an item", () => {
      const bare = render(FileList, props());
      expect(contextmenu(bare.querySelector(".ac-sketch-row")!).defaultPrevented).toBe(false);
    });

    it("opens no menu for a folder", () => {
      const bare = render(FileList, props());
      contextmenu(bare.querySelector(".ac-folder-toggle")!);
      expect(menus).toHaveLength(0);
    });
  });

  describe("when a nested folder is right-clicked", () => {
    const nested = () => {
      const onnewfolder = vi.fn();
      const ondeletefolder = vi.fn();
      const target = render(FileList, { ...props(), folders: ["A", "A/inner"], items: [], onnewfolder, onrenamefolder: vi.fn(), ondeletefolder });
      contextmenu(target.querySelector(".ac-folder[aria-label='A / inner'] .ac-folder-toggle")!);
      return { target, onnewfolder, ondeletefolder, menu: menus.at(-1)! };
    };

    it("offers New folder first", () => {
      expect(nested().menu.titles).toEqual(["New folder…", "Rename…", "Delete folder…"]);
    });

    it("gives New folder a folder-plus icon", () => {
      expect(nested().menu.items[0].icon).toBe("folder-plus");
    });

    it("makes the folder inside the one right-clicked", () => {
      const { menu, onnewfolder } = nested();
      menu.choose("New folder…");
      expect(onnewfolder).toHaveBeenCalledWith("A/inner");
    });

    it("makes one at the top level from the header", () => {
      const { target, onnewfolder } = nested();
      click(target.querySelector<HTMLButtonElement>(".ac-new-folder")!);
      expect(onnewfolder).toHaveBeenLastCalledWith("");
    });

    it("opens its own menu, not its parent's", () => {
      nested();
      expect(menus).toHaveLength(1);
    });

    it("deletes itself, not its parent", () => {
      const { menu, ondeletefolder } = nested();
      menu.choose("Delete folder…");
      expect(ondeletefolder).toHaveBeenCalledWith("A/inner");
    });
  });
});
