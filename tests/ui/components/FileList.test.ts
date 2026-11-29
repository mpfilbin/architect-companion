// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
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
