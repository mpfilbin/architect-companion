// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { obsidianIcons } from "../../../src/infrastructure/obsidian/ObsidianIcons";

describe("The Obsidian icons", () => {
  it("draws the named icon into the element", () => {
    const el = document.createElement("span");
    obsidianIcons.setIcon(el, "folder");
    expect(el.getAttribute("data-icon")).toBe("folder");
  });

  it("gives the element a tooltip", () => {
    const el = document.createElement("span");
    obsidianIcons.setTooltip(el, "What this is");
    expect(el.getAttribute("data-tooltip")).toBe("What this is");
  });
});
