// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { App, Component, markdownRenders, resetObsidianStandIn } from "obsidian";
import { mermaidMarkdown, mermaidSvg, renderMermaidPreview } from "../../src/services/mermaid";

beforeEach(() => resetObsidianStandIn());

describe("mermaid service", () => {
  it("fences the source so it cannot close the block early", () => {
    expect(mermaidMarkdown("graph TD\nA-->B")).toBe("```mermaid\ngraph TD\nA-->B\n```");
    expect(mermaidMarkdown("%% ```` x")).toBe("`````mermaid\n%% ```` x\n`````");
  });

  it("renders through Obsidian's MarkdownRenderer into a cleared element", async () => {
    const el = document.createElement("div");
    el.textContent = "old";
    await renderMermaidPreview(new App() as never, "graph TD", el, new Component() as never);
    expect(markdownRenders).toEqual([{ markdown: "```mermaid\ngraph TD\n```", sourcePath: "" }]);
    expect(el.textContent).not.toContain("old");
  });

  it("renders SVG with unique ids", async () => {
    const a = await mermaidSvg("graph TD");
    const b = await mermaidSvg("graph TD");
    expect(a).toMatch(/^<svg/);
    expect(a).not.toBe(b);
  });
});
