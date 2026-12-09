// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { KrokiClient } from "../../src/services/kroki";
import { REPORT_NOTE, REPORT_PDF, budgetStages, buildPortableReport, buildReportPdf, exportReportNote, exportReportPdf } from "../../src/services/report-export";
import type { PdfWindow } from "../../src/services/pdf";
import { makeApp, seedProject } from "../support/vault";
import { pngHeader } from "../support/png";

beforeEach(() => resetObsidianStandIn());

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;
const AT = new Date("2026-11-29T12:00:00.000Z");
const PNG = new Uint8Array([137, 80, 78, 71]).buffer;
const pngUrl = `data:image/png;base64,${Buffer.from(new Uint8Array(PNG)).toString("base64")}`;
// About 2.1M base64 characters: over the PDF's URL budget on its own.
const hugePng = async () => new Uint8Array(1_600_000).buffer;

async function setup(enabled: boolean, status = 200) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/diagrams/flow.mmd", "graph TD\nA-->B\n");
  await env.vault.seed("P/diagrams/context.puml", "@startuml\nA->B\n@enduml\n");
  const store = await ProjectStore.open(env.app, "P");
  const snapshot = await store.loadAll();
  const request = vi.fn(async () => ({ status, text: status === 200 ? "<svg k/>" : "bad", arrayBuffer: enc(status === 200 ? "<svg k/>" : "bad") }));
  const kroki = new KrokiClient(() => ({ enabled, url: "https://kroki.io" }), request);
  return { env, store, snapshot, kroki, request };
}

function pdfWindow() {
  let html = "";
  const win: PdfWindow = {
    webContents: { printToPDF: vi.fn(async () => new Uint8Array([37, 80, 68, 70])), setWindowOpenHandler: vi.fn(), on: vi.fn() },
    loadURL: vi.fn(async (url: string) => { html = Buffer.from(url.split(",")[1], "base64").toString("utf8"); }),
    isDestroyed: () => false,
    destroy: vi.fn(),
  };
  const BrowserWindow = vi.fn(function () { return win; }) as never;
  return { win, BrowserWindow, page: () => html };
}

describe("report export", () => {
  it("writes the note with front matter, a Mermaid fence and a Kroki SVG embed", async () => {
    const { env, store, snapshot, kroki } = await setup(true);
    const file = await exportReportNote({ store, kroki, snapshot, now: AT });
    expect(file.path).toBe(`P/${REPORT_NOTE}`);
    const note = env.vault.text(`P/${REPORT_NOTE}`)!;
    expect(note.startsWith("---\ngenerated: 2026-11-29T12:00:00.000Z\ncssclasses: [architect-report]\n---\n")).toBe(true);
    expect(note).toContain("```mermaid\ngraph TD\nA-->B\n```");
    expect(note).toContain("![[P/report-assets/context.puml.svg]]");
    expect(env.vault.text("P/report-assets/context.puml.svg")).toBe("<svg k/>");
  });

  it("names assets after the whole file name, so diagrams sharing a stem do not collide", async () => {
    const { env, store, kroki, request } = await setup(true);
    await env.vault.seed("P/diagrams/context.d2", "a -> b\n");
    request.mockImplementation(async (params: unknown) => {
      const svg = String((params as { url: string }).url).includes("/d2/") ? "<svg d2/>" : "<svg puml/>";
      return { status: 200, text: svg, arrayBuffer: enc(svg) };
    });
    const snapshot = await store.loadAll();
    await exportReportNote({ store, kroki, snapshot, now: AT });
    const note = env.vault.text(`P/${REPORT_NOTE}`)!;
    expect(note).toContain("![[P/report-assets/context.puml.svg]]");
    expect(note).toContain("![[P/report-assets/context.d2.svg]]");
    expect(env.vault.text("P/report-assets/context.puml.svg")).toBe("<svg puml/>");
    expect(env.vault.text("P/report-assets/context.d2.svg")).toBe("<svg d2/>");
  });

  it("falls back to fenced source when Kroki is off or fails, sending nothing while off", async () => {
    const off = await setup(false);
    await exportReportNote({ store: off.store, kroki: off.kroki, snapshot: off.snapshot, now: AT });
    expect(off.env.vault.text(`P/${REPORT_NOTE}`)).toContain("```plantuml\n@startuml\nA->B\n@enduml\n```");
    expect(off.request).not.toHaveBeenCalled();
    const failing = await setup(true, 500);
    await exportReportNote({ store: failing.store, kroki: failing.kroki, snapshot: failing.snapshot, now: AT });
    expect(failing.env.vault.text(`P/${REPORT_NOTE}`)).toContain("```plantuml");
    expect(failing.env.vault.text("P/report-assets/context.puml.svg")).toBeUndefined();
  });

  it("falls back to diagram source in the PDF when rendered images would make it too large", async () => {
    const { env, store, snapshot, kroki, request } = await setup(true);
    const huge = `<svg>${"x".repeat(1_600_000)}</svg>`;
    request.mockImplementation(async () => ({ status: 200, text: huge, arrayBuffer: enc(huge) }));
    const { win, BrowserWindow, page } = pdfWindow();
    await exportReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app });
    expect(win.loadURL).toHaveBeenCalled();
    expect(page()).not.toContain("<img");
    expect(page()).toContain("Diagram could not be rendered. Source:</p><pre>@startuml");
  });

  it("refuses a PDF that is too large even without images", async () => {
    const { env, store, kroki } = await setup(false);
    await env.vault.seed("P/diagrams/big.d2", `${"a -> b\n".repeat(250_000)}`);
    const snapshot = await store.loadAll();
    const { BrowserWindow } = pdfWindow();
    await expect(exportReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app })).rejects.toThrow(
      "This report is too large to export as PDF. Export the Markdown note instead.",
    );
    expect(BrowserWindow).not.toHaveBeenCalled();
    expect(env.vault.binary(`P/${REPORT_PDF}`)).toBeUndefined();
  });

  it("prints the PDF from self-contained HTML with data-URL images", async () => {
    const { env, store, snapshot, kroki } = await setup(true);
    let html = "";
    const win: PdfWindow = {
      webContents: { printToPDF: vi.fn(async () => new Uint8Array([37, 80, 68, 70])), setWindowOpenHandler: vi.fn(), on: vi.fn() },
      loadURL: vi.fn(async (url: string) => { html = Buffer.from(url.split(",")[1], "base64").toString("utf8"); }),
      isDestroyed: () => false,
      destroy: vi.fn(),
    };
    const BrowserWindow = vi.fn(function () { return win; }) as never;
    const file = await exportReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app });
    expect(file.path).toBe(`P/${REPORT_PDF}`);
    expect(new Uint8Array(env.vault.binary(`P/${REPORT_PDF}`)!)).toEqual(new Uint8Array([37, 80, 68, 70]));
    expect(html).toContain("<!doctype html>");
    expect(html.match(/<img src="data:image\/svg\+xml;base64,/g)).toHaveLength(2);
    expect(html).not.toMatch(/src="https?:/);
  });

  it("embeds report notes in the Markdown note and converts them in the PDF", async () => {
    const { env, store, snapshot, kroki } = await setup(false);
    await env.vault.seed("P/notes/Kickoff.md", "# Agenda\n\n- one\n");
    await env.vault.seed("P/notes/_index.md", '---\nlinked: []\nreport:\n  - "[[Kickoff]]"\n---\n');
    await exportReportNote({ store, kroki, snapshot, now: AT });
    expect(env.vault.text(`P/${REPORT_NOTE}`)).toContain("## Notes\n\n### Kickoff\n\n![[Kickoff]]");
    const { BrowserWindow, page } = pdfWindow();
    await exportReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app });
    expect(page()).toContain("<h3>Kickoff</h3>");
    expect(page()).toContain("<h4>Agenda</h4>");
    expect(page()).not.toContain("![[Kickoff]]");
  });

  it("renders note diagrams and sketches as pictures in the PDF", async () => {
    const { env, store, snapshot, kroki } = await setup(false);
    await env.vault.seed("P/notes/Kickoff.md", "# Agenda\n\n```mermaid\nflowchart LR\n```\n\n![[s.tldr]]\n");
    await env.vault.seed("P/sketches/s.tldr", "{}");
    await env.vault.seed("P/notes/_index.md", '---\nlinked: []\nreport:\n  - "[[Kickoff]]"\n---\n');
    const tldrawPng = vi.fn(async () => PNG);
    const { BrowserWindow, page } = pdfWindow();
    await exportReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app, tldrawPng });
    const notes = page().slice(page().indexOf("<h2>Notes</h2>"));
    expect(notes).toContain("<h3>Kickoff</h3>");
    // The Mermaid fence stays SVG; the tldraw embed is rasterized.
    expect(notes.match(/<img src="data:image\/svg\+xml;base64,/g)).toHaveLength(1);
    expect(notes).toContain(`<img src="${pngUrl}"`);
    // Once for the note's embed, once for the Sketches section.
    expect(tldrawPng).toHaveBeenCalledTimes(2);
  });

  it("drops note pictures before module diagrams when the PDF would be too large", async () => {
    const { env, store, snapshot, kroki } = await setup(false);
    await env.vault.seed("P/notes/Kickoff.md", "# Agenda\n\n![[s.tldr]]\n");
    await env.vault.seed("P/sketches/s.tldr", "{}");
    await env.vault.seed("P/notes/_index.md", '---\nlinked: []\nreport:\n  - "[[Kickoff]]"\n---\n');
    const { win, BrowserWindow, page } = pdfWindow();
    await exportReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app, tldrawPng: hugePng });
    expect(win.loadURL).toHaveBeenCalled();
    expect(page()).toContain("Embedded: s.tldr (not included)");
    expect(page()).toContain('<img src="data:image/svg+xml;base64,');
  });
});

describe("choosing what goes in the report", () => {
  async function chosen() {
    const ctx = await setup(false);
    await ctx.env.vault.seed("P/sketches/a.tldr", '{"document":{}}');
    await ctx.env.vault.seed("P/sketches/map.tldr", '{"document":{"map":true}}');
    return ctx;
  }
  const svg = async () => "<svg/>";

  it("includes every diagram and sketch until a choice is made", async () => {
    const { env, store, snapshot, kroki } = await chosen();
    await exportReportNote({ store, kroki, snapshot, now: AT, tldrawSvg: svg });
    const note = env.vault.text("P/Architecture report.md")!;
    for (const title of ["### Flow (Mermaid)", "### Context (PlantUML)", "### A", "### Map"]) expect(note).toContain(title);
  });

  it("leaves out the diagrams and sketches that were taken out, in the note, the PDF and the portable file", async () => {
    const { env, store, snapshot, kroki } = await chosen();
    await store.setReportIncluded("diagram", "context.puml", false);
    await store.setReportIncluded("sketch", "map.tldr", false);
    await exportReportNote({ store, kroki, snapshot, now: AT, tldrawSvg: svg });
    const note = env.vault.text("P/Architecture report.md")!;
    expect(note).toContain("### Flow (Mermaid)");
    expect(note).toContain("### A");
    expect(note).not.toContain("Context (PlantUML)");
    expect(note).not.toContain("### Map");
    const { BrowserWindow, page } = pdfWindow();
    await buildReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app, tldrawPng: async () => PNG });
    expect(page()).toContain("Flow");
    expect(page()).not.toContain("Context");
    expect(page()).not.toContain(">Map<");
    const portable = await buildPortableReport({ store, kroki, snapshot, now: AT, app: env.app, tldrawSvg: svg });
    expect(portable).toContain("### Flow (Mermaid)");
    expect(portable).not.toContain("Context (PlantUML)");
    expect(portable).not.toContain("### Map");
  });

  it("leaves the Diagrams and Sketches sections out when nothing is chosen for them", async () => {
    const { env, store, snapshot, kroki } = await chosen();
    for (const name of ["flow.mmd", "context.puml"]) await store.setReportIncluded("diagram", name, false);
    for (const name of ["a.tldr", "map.tldr"]) await store.setReportIncluded("sketch", name, false);
    await exportReportNote({ store, kroki, snapshot, now: AT, tldrawSvg: svg });
    const note = env.vault.text("P/Architecture report.md")!;
    expect(note).not.toContain("(Mermaid)");
    expect(note).not.toContain("### A");
  });
});

const sectionOf = (text: string, start: string, end: string) => text.slice(text.indexOf(start), text.indexOf(end));

describe("sketches section", () => {
  async function withSketches() {
    const ctx = await setup(false);
    await ctx.env.vault.seed("P/sketches/a.tldr", '{"document":{}}');
    await ctx.env.vault.seed("P/sketches/map.tldr", '{"document":{"map":true}}');
    return ctx;
  }

  it("titles foldered diagrams and sketches with their folders, and mirrors the folders in report assets", async () => {
    const { env, store, snapshot, kroki } = await setup(false);
    await env.vault.seed("P/diagrams/Payments/flow.mmd", "graph TD\n");
    await env.vault.seed("P/sketches/Payments/Refunds/board.tldr", '{"document":{}}');
    await exportReportNote({ store, kroki, snapshot, now: AT, tldrawSvg: async () => "<svg/>" });
    const note = env.vault.text("P/Architecture report.md")!;
    expect(note).toContain("### Payments / Flow (Mermaid)");
    expect(note).toContain("### Payments / Refunds / Board");
    expect(note).toContain("![[P/report-assets/Payments/Refunds/board.tldr.svg]]");
    expect(env.vault.text("P/report-assets/Payments/Refunds/board.tldr.svg")).toBe("<svg/>");
  });

  it("renders every sketch as a PNG in the PDF", async () => {
    const { env, store, snapshot, kroki } = await withSketches();
    const tldrawPng = vi.fn(async () => PNG);
    const { BrowserWindow, page } = pdfWindow();
    await exportReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app, tldrawPng });
    const section = sectionOf(page(), "<h2>Sketches</h2>", "</main>");
    // Rasterized for the PDF: print-time text layout can reflow tldraw's foreignObject labels.
    expect(section).toContain(`<img src="${pngUrl}" alt="A">`);
    expect(section).toContain(`<img src="${pngUrl}" alt="Map">`);
    expect(tldrawPng).toHaveBeenCalledWith({ document: {} });
    expect(section).not.toContain("width=");
    expect(page().indexOf("<h2>Architecture decisions</h2>")).toBeLessThan(page().indexOf("<h2>Sketches</h2>"));
  });

  it("sizes a tldraw sketch's PNG at the sketch's 1x size in the PDF", async () => {
    const { env, store, snapshot, kroki } = await withSketches();
    const { BrowserWindow, page } = pdfWindow();
    await exportReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app, tldrawPng: async () => pngHeader(1200, 800) });
    expect(sectionOf(page(), "<h2>Sketches</h2>", "</main>")).toMatch(/<img src="data:image\/png;base64,[^"]+" alt="A" width="600" height="400">/);
  });

  it("shows placeholders in the PDF when a sketch can't be rendered", async () => {
    const { env, store, snapshot, kroki } = await withSketches();
    const { BrowserWindow, page } = pdfWindow();
    await exportReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app, tldrawPng: async () => null });
    expect(page()).toContain('<h3>A</h3>\n<p class="muted">Sketch could not be rendered: A</p>');
    expect(page()).toContain('<h3>Map</h3>\n<p class="muted">Sketch could not be rendered: Map</p>');
  });

  it("shows placeholders in the PDF when a renderer throws or none is given", async () => {
    const { env, store, snapshot, kroki } = await withSketches();
    const { BrowserWindow, page } = pdfWindow();
    await exportReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app });
    expect(page()).toContain("Sketch could not be rendered: A");
    await exportReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app, tldrawPng: async () => { throw new Error("timeout"); } });
    expect(page()).toContain("Sketch could not be rendered: A");
    expect(page()).toContain("Sketch could not be rendered: Map");
    expect(sectionOf(page(), "<h2>Sketches</h2>", "</main>")).not.toContain("<img");
  });

  it("writes tldraw SVGs to report-assets and embeds them in the Markdown note", async () => {
    const { env, store, snapshot, kroki } = await withSketches();
    const tldrawSvg = vi.fn(async () => "<svg>t</svg>");
    await exportReportNote({ store, kroki, snapshot, now: AT, tldrawSvg });
    expect(env.vault.text("P/report-assets/a.tldr.svg")).toBe("<svg>t</svg>");
    const note = env.vault.text(`P/${REPORT_NOTE}`)!;
    expect(note).toContain("### A\n\n![[P/report-assets/a.tldr.svg]]");
    expect(note).toContain("### Map\n\n![[P/report-assets/map.tldr.svg]]");
    expect(note.indexOf("## Sketches")).toBeGreaterThan(note.indexOf("## Diagrams"));
  });

  it("writes a placeholder line in the Markdown note when a tldraw sketch can't be rendered", async () => {
    const { env, store, snapshot, kroki } = await withSketches();
    await exportReportNote({ store, kroki, snapshot, now: AT });
    await exportReportNote({ store, kroki, snapshot, now: AT, tldrawSvg: async () => { throw new Error("timeout"); } });
    expect(env.vault.text(`P/${REPORT_NOTE}`)).toContain("### A\n\n_Sketch could not be rendered: A_");
    expect(env.vault.text("P/report-assets/a.tldr.svg")).toBeUndefined();
  });

  it("omits the section when the project has no sketches", async () => {
    const { env, store, snapshot, kroki } = await setup(false);
    await exportReportNote({ store, kroki, snapshot, now: AT });
    expect(env.vault.text(`P/${REPORT_NOTE}`)).not.toContain("## Sketches");
  });

  it("drops sketch pictures together with note pictures when the PDF would be too large", async () => {
    const { env, store, snapshot, kroki } = await setup(true);
    await env.vault.seed("P/sketches/a.tldr", '{"document":{}}');
    const { win, BrowserWindow, page } = pdfWindow();
    await exportReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app, tldrawPng: hugePng });
    expect(win.loadURL).toHaveBeenCalled();
    expect(page()).toContain('<p class="muted">Sketch could not be rendered: A</p>');
    // The Diagrams module's images survive.
    expect(sectionOf(page(), "<h2>Diagrams</h2>", "<h2>Sketches</h2>")).toContain('<img src="data:image/svg+xml;base64,');
  });
});

describe("budgetStages", () => {
  const note = { title: "N", missing: false, embed: null, blocks: [
    { kind: "picture" as const, alt: "p", url: "data:p", placeholder: "Embedded: p (not included)" },
    { kind: "image" as const, alt: "d", url: "data:d", embed: null, lang: "mermaid", source: "x" },
  ] };
  const diagram = { diagram: { fileName: "a.mmd", title: "A", type: "mermaid", updatedAt: 0, source: "x" }, imageUrl: "data:m", embed: null };

  const sketch = { title: "S", url: "data:s", embed: null };

  it("drops note and sketch pictures, then note diagrams, then module diagrams, cumulatively", () => {
    const stages = budgetStages([note], [diagram], [sketch]);
    const urls = stages.map((s) => [...s.notes[0].blocks.map((b) => ("url" in b ? b.url : null)), s.sketches[0].url, s.diagrams[0].imageUrl]);
    expect(urls).toEqual([
      ["data:p", "data:d", "data:s", "data:m"],
      [null, "data:d", null, "data:m"],
      [null, null, null, "data:m"],
      [null, null, null, null],
    ]);
  });
});

describe("portable report", () => {
  const images = (markdown: string) => markdown.match(/!\[[^\]]*\]\(data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+\)/g) ?? [];

  it("is one Markdown file with every diagram as an inline image, and nothing for Obsidian", async () => {
    const { env, store, snapshot, kroki } = await setup(true);
    const markdown = await buildPortableReport({ store, kroki, snapshot, now: AT, app: env.app });
    expect(images(markdown)).toHaveLength(2);
    expect(markdown).not.toContain("![[");
    expect(markdown.startsWith("---")).toBe(false);
    expect(markdown).not.toContain("cssclasses");
    expect(markdown).toContain("# Payments");
    expect(markdown).not.toContain("```mermaid");
  });

  it("writes nothing to the vault", async () => {
    const { env, store, snapshot, kroki } = await setup(true);
    await env.vault.seed("P/sketches/a.tldr", '{"document":{}}');
    await buildPortableReport({ store, kroki, snapshot, now: AT, app: env.app, tldrawSvg: async () => "<svg>t</svg>" });
    expect(env.vault.text(`P/${REPORT_NOTE}`)).toBeUndefined();
    expect(env.vault.text("P/report-assets/a.tldr.svg")).toBeUndefined();
    expect(env.vault.text("P/report-assets/context.puml.svg")).toBeUndefined();
  });

  it("keeps a diagram's fenced source when it can't be rendered, such as a Kroki type while Kroki is off", async () => {
    const { env, store, snapshot, kroki } = await setup(false);
    const markdown = await buildPortableReport({ store, kroki, snapshot, now: AT, app: env.app });
    expect(images(markdown)).toHaveLength(1);
    expect(markdown).toContain("```plantuml\n@startuml\nA->B\n@enduml\n```");
  });

  it("inlines each sketch as an image under its title, or says it could not be rendered", async () => {
    const { env, store, snapshot, kroki } = await setup(false);
    await env.vault.seed("P/sketches/a.tldr", '{"document":{}}');
    await env.vault.seed("P/sketches/map.tldr", '{"document":{"map":true}}');
    const markdown = await buildPortableReport({
      store, kroki, snapshot, now: AT, app: env.app,
      tldrawSvg: async (snapshotValue) => ((snapshotValue as { document: { map?: boolean } }).document.map ? null : "<svg>a</svg>"),
    });
    const svgA = Buffer.from("<svg>a</svg>").toString("base64");
    expect(markdown).toContain(`### A\n\n![A](data:image/svg+xml;base64,${svgA})`);
    expect(markdown).toContain("### Map\n\n_Sketch could not be rendered: Map_");
    expect(markdown).not.toContain("![[");
  });

  it("includes the report's notes as content instead of a link to a vault note", async () => {
    const { env, store, snapshot, kroki } = await setup(false);
    await env.vault.seed("P/notes/Kickoff.md", "# Agenda\n\n- one\n");
    await env.vault.seed("P/notes/_index.md", '---\nlinked: []\nreport:\n  - "[[Kickoff]]"\n---\n');
    const markdown = await buildPortableReport({ store, kroki, snapshot, now: AT, app: env.app });
    expect(markdown).toContain("### Kickoff");
    expect(markdown).toContain("#### Agenda");
    expect(markdown).toContain("- one");
    expect(markdown).not.toContain("![[Kickoff]]");
  });

  it("keeps brackets in a title out of the image text", async () => {
    const { env, store, snapshot, kroki } = await setup(false);
    await env.vault.seed("P/sketches/a[1].tldr", '{"document":{}}');
    const markdown = await buildPortableReport({ store, kroki, snapshot, now: AT, app: env.app, tldrawSvg: async () => "<svg/>" });
    expect(markdown).toMatch(/!\[A1\]\(data:image\/svg\+xml/);
  });
});

describe("buildReportPdf", () => {
  it("returns the PDF bytes without writing a file, and exportReportPdf writes those same bytes", async () => {
    const { env, store, snapshot, kroki } = await setup(true);
    const { BrowserWindow } = pdfWindow();
    const bytes = await buildReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app });
    expect(new Uint8Array(bytes)).toEqual(new Uint8Array([37, 80, 68, 70]));
    expect(env.vault.binary(`P/${REPORT_PDF}`)).toBeUndefined();
    await exportReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow: pdfWindow().BrowserWindow, app: env.app });
    expect(new Uint8Array(env.vault.binary(`P/${REPORT_PDF}`)!)).toEqual(new Uint8Array(bytes));
  });
});
