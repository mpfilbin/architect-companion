// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { KrokiClient } from "../../src/services/kroki";
import { REPORT_NOTE, REPORT_PDF, budgetStages, exportReportNote, exportReportPdf } from "../../src/services/report-export";
import type { PdfWindow } from "../../src/services/pdf";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

const enc = (t: string) => new TextEncoder().encode(t).buffer as ArrayBuffer;
const AT = new Date("2026-11-29T12:00:00.000Z");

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
    const tldrawSvg = vi.fn(async () => "<svg>t</svg>");
    const { BrowserWindow, page } = pdfWindow();
    await exportReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app, tldrawSvg });
    const notes = page().slice(page().indexOf("<h2>Notes</h2>"));
    expect(notes).toContain("<h3>Kickoff</h3>");
    expect(notes.match(/<img src="data:image\/svg\+xml;base64,/g)).toHaveLength(2);
    expect(tldrawSvg).toHaveBeenCalledTimes(1);
  });

  it("drops note pictures before module diagrams when the PDF would be too large", async () => {
    const { env, store, snapshot, kroki } = await setup(false);
    await env.vault.seed("P/notes/Kickoff.md", "# Agenda\n\n![[s.tldr]]\n");
    await env.vault.seed("P/sketches/s.tldr", "{}");
    await env.vault.seed("P/notes/_index.md", '---\nlinked: []\nreport:\n  - "[[Kickoff]]"\n---\n');
    const tldrawSvg = async () => "<svg>" + "x".repeat(2_100_000) + "</svg>";
    const { win, BrowserWindow, page } = pdfWindow();
    await exportReportPdf({ store, kroki, snapshot, now: AT, BrowserWindow, app: env.app, tldrawSvg });
    expect(win.loadURL).toHaveBeenCalled();
    expect(page()).toContain("Embedded: s.tldr (not included)");
    expect(page()).toContain('<img src="data:image/svg+xml;base64,');
  });
});

describe("budgetStages", () => {
  const note = { title: "N", missing: false, embed: null, blocks: [
    { kind: "picture" as const, alt: "p", url: "data:p", placeholder: "Embedded: p (not included)" },
    { kind: "image" as const, alt: "d", url: "data:d", embed: null, lang: "mermaid", source: "x" },
  ] };
  const diagram = { diagram: { fileName: "a.mmd", title: "A", type: "mermaid", updatedAt: 0, source: "x" }, imageUrl: "data:m", embed: null };

  it("drops note pictures, then note diagrams, then module diagrams, cumulatively", () => {
    const stages = budgetStages([note], [diagram]);
    const urls = stages.map((s) => [...s.notes[0].blocks.map((b) => ("url" in b ? b.url : null)), s.diagrams[0].imageUrl]);
    expect(urls).toEqual([
      ["data:p", "data:d", "data:m"],
      [null, "data:d", "data:m"],
      [null, null, "data:m"],
      [null, null, null],
    ]);
  });
});
