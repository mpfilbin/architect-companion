// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { App, Component, markdownRenders, resetObsidianStandIn } from "obsidian";
import { mermaidMarkdown, mermaidSvg, obsidianMermaid, renderMermaidPreview } from "../../../src/infrastructure/obsidian/mermaid";

describe("Fencing Mermaid source as Markdown", () => {
  describe("when the source has no backticks", () => {
    it("fences it with three backticks", () => {
      expect(mermaidMarkdown("graph TD\nA-->B")).toBe("```mermaid\ngraph TD\nA-->B\n```");
    });
  });

  describe("when the source has a run of backticks", () => {
    it("uses a longer fence, so the source cannot close the block early", () => {
      expect(mermaidMarkdown("%% ```` x")).toBe("`````mermaid\n%% ```` x\n`````");
    });
  });
});

describe("Rendering a Mermaid preview", () => {
  let el: HTMLElement;

  beforeEach(async () => {
    resetObsidianStandIn();
    el = document.createElement("div");
    el.textContent = "old";
    await renderMermaidPreview(new App() as never, "graph TD", el, new Component() as never);
  });

  it("renders the fenced source through Obsidian's MarkdownRenderer", () => {
    expect(markdownRenders).toEqual([{ markdown: "```mermaid\ngraph TD\n```", sourcePath: "" }]);
  });

  it("clears the element first", () => {
    expect(el.textContent).not.toContain("old");
  });
});

describe("Rendering Mermaid as SVG", () => {
  it("renders an SVG", async () => {
    expect(await mermaidSvg("graph TD")).toMatch(/^<svg/);
  });

  it("gives each render unique ids", async () => {
    expect(await mermaidSvg("graph TD")).not.toBe(await mermaidSvg("graph TD"));
  });
});

describe("The Obsidian Mermaid renderer", () => {
  it("draws SVG", async () => {
    expect(await obsidianMermaid.svg("graph TD")).toMatch(/^<svg/);
  });
});
