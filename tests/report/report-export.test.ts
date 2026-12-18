import { describe, expect, it, vi } from "vitest";
import { REPORT_NOTE, REPORT_PDF, budgetStages, buildPortableReport, buildReportPdf, exportReportNote, exportReportPdf } from "../../src/report/report-export";
import type { SketchRenderer } from "../../src/report/ports/SketchRenderer";
import { InMemoryLinkedFiles } from "../support/doubles/InMemoryLinkedFiles";
import { InMemoryReportProject } from "../support/doubles/InMemoryReportProject";
import { RecordingKroki } from "../support/doubles/RecordingKroki";
import { RecordingPdfRenderer } from "../support/doubles/RecordingPdfRenderer";
import { RecordingSketchRenderer } from "../support/doubles/RecordingSketchRenderer";
import { emptySnapshot } from "../support/fixtures";
import { pngHeader } from "../support/png";

const AT = new Date("2026-11-29T12:00:00.000Z");
const PNG = new Uint8Array([137, 80, 78, 71]).buffer;
const pngUrl = `data:image/png;base64,${Buffer.from(new Uint8Array(PNG)).toString("base64")}`;
const SVG_IMG = '<img src="data:image/svg+xml;base64,';
// About 2.1M base64 characters: over the PDF's URL budget on its own.
const hugePng = async () => new Uint8Array(1_600_000).buffer;
const sectionOf = (text: string, start: string, end: string) => text.slice(text.indexOf(start), text.indexOf(end));

async function setup(enabled: boolean, failing = false) {
  const store = new InMemoryReportProject("P").addDiagram("flow.mmd", "graph TD\nA-->B\n").addDiagram("context.puml", "@startuml\nA->B\n@enduml\n");
  const kroki = new RecordingKroki(enabled);
  if (failing) kroki.draw = async () => { throw new Error("bad"); };
  return { store, kroki, files: new InMemoryLinkedFiles(), snapshot: emptySnapshot() };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

function recordingPdf() {
  const renderer = new RecordingPdfRenderer();
  return { renderer, page: () => renderer.pages.at(-1) ?? "" };
}

const mermaid = { svg: async (source: string) => `<svg>${source}</svg>` };
const input = (c: Ctx, draws: Partial<SketchRenderer> = {}) => ({ ...c, mermaid, sketches: new RecordingSketchRenderer(draws), now: AT });
const note = (c: Ctx, draws?: Partial<SketchRenderer>) => exportReportNote(input(c, draws));
const portable = (c: Ctx, draws?: Partial<SketchRenderer>) => buildPortableReport(input(c, draws));
const pdf = async (c: Ctx, draws?: Partial<SketchRenderer>) => {
  const printer = recordingPdf();
  const file = await exportReportPdf({ ...input(c, draws), pdf: printer.renderer });
  return { ...printer, file };
};
const noteText = (c: Ctx) => c.store.text(REPORT_NOTE)!;
const withNotes = async (c: Ctx, body: string) => void c.store.addNote("Kickoff", body);
const withSketches = async () => {
  const c = await setup(false);
  c.store.addSketch("a.tldr", '{"document":{}}').addSketch("map.tldr", '{"document":{"map":true}}');
  return c;
};

describe("Exporting the report as a note", () => {
  describe("when Kroki is on", () => {
    it("writes it to the report note path", async () => {
      const c = await setup(true);
      expect((await note(c)).path).toBe(`P/${REPORT_NOTE}`);
    });

    it("starts with front matter", async () => {
      const c = await setup(true);
      await note(c);
      expect(noteText(c).startsWith("---\ngenerated: 2026-11-29T12:00:00.000Z\ncssclasses: [architect-report]\n---\n")).toBe(true);
    });

    it("fences Mermaid diagrams", async () => {
      const c = await setup(true);
      await note(c);
      expect(noteText(c)).toContain("```mermaid\ngraph TD\nA-->B\n```");
    });

    it("embeds Kroki diagrams as SVG files", async () => {
      const c = await setup(true);
      await note(c);
      expect(noteText(c)).toContain("![[P/report-assets/context.puml.svg]]");
    });

    it("writes the Kroki SVG to report-assets", async () => {
      const c = await setup(true);
      await note(c);
      expect(c.store.text("report-assets/context.puml.svg")).toBe("<svg k/>");
    });
  });

  describe("when two diagrams share a stem", () => {
    const exported = async () => {
      const c = await setup(true);
      c.store.addDiagram("context.d2", "a -> b\n");
      c.kroki.draw = async (type) => (type === "d2" ? "<svg d2/>" : "<svg puml/>");
      await note(c);
      return c;
    };

    it("names each asset after the whole file name, embedding the first", async () => {
      expect(noteText(await exported())).toContain("![[P/report-assets/context.puml.svg]]");
    });

    it("embeds the second", async () => {
      expect(noteText(await exported())).toContain("![[P/report-assets/context.d2.svg]]");
    });

    it("keeps each asset's own SVG", async () => {
      const c = await exported();
      expect([c.store.text("report-assets/context.puml.svg"), c.store.text("report-assets/context.d2.svg")]).toEqual(["<svg puml/>", "<svg d2/>"]);
    });
  });

  describe("when Kroki is off", () => {
    it("falls back to the fenced source", async () => {
      const c = await setup(false);
      await note(c);
      expect(noteText(c)).toContain("```plantuml\n@startuml\nA->B\n@enduml\n```");
    });

    it("sends nothing to Kroki", async () => {
      const c = await setup(false);
      await note(c);
      expect(c.kroki.requests).toEqual([]);
    });
  });

  describe("when Kroki fails", () => {
    it("falls back to the fenced source", async () => {
      const c = await setup(true, true);
      await note(c);
      expect(noteText(c)).toContain("```plantuml");
    });

    it("writes no asset", async () => {
      const c = await setup(true, true);
      await note(c);
      expect(c.store.text("report-assets/context.puml.svg")).toBeUndefined();
    });
  });

  describe("when the report includes notes", () => {
    it("embeds them in the Markdown note", async () => {
      const c = await setup(false);
      await withNotes(c, "# Agenda\n\n- one\n");
      await note(c);
      expect(noteText(c)).toContain("## Notes\n\n### Kickoff\n\n![[Kickoff]]");
    });
  });

  describe("when the project has no sketches", () => {
    it("omits the Sketches section", async () => {
      const c = await setup(false);
      await note(c);
      expect(noteText(c)).not.toContain("## Sketches");
    });
  });

  describe("when the project has foldered diagrams and sketches", () => {
    const exported = async () => {
      const c = await setup(false);
      c.store.addDiagram("Payments/flow.mmd", "graph TD\n");
      c.store.addSketch("Payments/Refunds/board.tldr", '{"document":{}}');
      await note(c, { svg: async () => "<svg/>" });
      return c;
    };

    it("titles a diagram with its folder", async () => {
      expect(noteText(await exported())).toContain("### Payments / Flow (Mermaid)");
    });

    it("titles a sketch with its folders", async () => {
      expect(noteText(await exported())).toContain("### Payments / Refunds / Board");
    });

    it("mirrors the folders in report assets", async () => {
      expect(noteText(await exported())).toContain("![[P/report-assets/Payments/Refunds/board.tldr.svg]]");
    });

    it("writes the sketch's SVG there", async () => {
      expect((await exported()).store.text("report-assets/Payments/Refunds/board.tldr.svg")).toBe("<svg/>");
    });
  });

  describe("when the project has tldraw sketches", () => {
    const exported = async () => {
      const c = await withSketches();
      await note(c, { svg: vi.fn(async () => "<svg>t</svg>") });
      return c;
    };

    it("writes each sketch's SVG to report-assets", async () => {
      expect((await exported()).store.text("report-assets/a.tldr.svg")).toBe("<svg>t</svg>");
    });

    it("embeds the first under its title", async () => {
      expect(noteText(await exported())).toContain("### A\n\n![[P/report-assets/a.tldr.svg]]");
    });

    it("embeds the second under its title", async () => {
      expect(noteText(await exported())).toContain("### Map\n\n![[P/report-assets/map.tldr.svg]]");
    });

    it("puts the Sketches section after the Diagrams", async () => {
      const text = noteText(await exported());
      expect(text.indexOf("## Sketches")).toBeGreaterThan(text.indexOf("## Diagrams"));
    });
  });

  describe("when a tldraw sketch can't be rendered", () => {
    const exported = async () => {
      const c = await withSketches();
      await note(c);
      await note(c, { svg: async () => { throw new Error("timeout"); } });
      return c;
    };

    it("writes a placeholder line", async () => {
      expect(noteText(await exported())).toContain("### A\n\n_Sketch could not be rendered: A_");
    });

    it("writes no asset", async () => {
      expect((await exported()).store.text("report-assets/a.tldr.svg")).toBeUndefined();
    });
  });
});

describe("Exporting the report as a PDF", () => {
  describe("when Kroki is on", () => {
    it("writes it to the report PDF path", async () => {
      const c = await setup(true);
      expect((await pdf(c)).file.path).toBe(`P/${REPORT_PDF}`);
    });

    it("saves the printed bytes", async () => {
      const c = await setup(true);
      await pdf(c);
      expect(new Uint8Array(c.store.written.get(REPORT_PDF) as ArrayBuffer)).toEqual(new Uint8Array([37, 80, 68, 70]));
    });

    it("prints self-contained HTML", async () => {
      const c = await setup(true);
      expect((await pdf(c)).page()).toContain("<!doctype html>");
    });

    it("inlines each diagram as a data-URL image", async () => {
      const c = await setup(true);
      expect((await pdf(c)).page().match(/<img src="data:image\/svg\+xml;base64,/g)).toHaveLength(2);
    });

    it("references no remote image", async () => {
      const c = await setup(true);
      expect((await pdf(c)).page()).not.toMatch(/src="https?:/);
    });
  });

  describe("when rendered images would make it too large", () => {
    const printed = async () => {
      const c = await setup(true);
      const huge = `<svg>${"x".repeat(1_600_000)}</svg>`;
      c.kroki.draw = async () => huge;
      return pdf(c);
    };

    it("still prints", async () => {
      expect((await printed()).renderer.pages).toHaveLength(1);
    });

    it("includes no image", async () => {
      expect((await printed()).page()).not.toContain("<img");
    });

    it("falls back to the diagram source", async () => {
      expect((await printed()).page()).toContain("Diagram could not be rendered. Source:</p><pre>@startuml");
    });
  });

  describe("when it is too large even without images", () => {
    const refused = async () => {
      const c = await setup(false);
      c.store.addDiagram("big.d2", "a -> b\n".repeat(250_000));
      const printer = recordingPdf();
      const result = exportReportPdf({ ...input(c), pdf: printer.renderer });
      return { c, printer, result };
    };

    it("refuses, suggesting the Markdown note", async () => {
      await expect((await refused()).result).rejects.toThrow("This report is too large to export as PDF. Export the Markdown note instead.");
    });

    it("prints nothing", async () => {
      const { printer, result } = await refused();
      await result.catch(() => undefined);
      expect(printer.renderer.pages).toEqual([]);
    });

    it("writes no file", async () => {
      const { c, result } = await refused();
      await result.catch(() => undefined);
      expect(c.store.written.get(REPORT_PDF)).toBeUndefined();
    });
  });

  describe("when the report includes notes", () => {
    const printed = async () => {
      const c = await setup(false);
      await withNotes(c, "# Agenda\n\n- one\n");
      return pdf(c);
    };

    it("converts each note's title", async () => {
      expect((await printed()).page()).toContain("<h3>Kickoff</h3>");
    });

    it("converts the note's content, demoting its headings", async () => {
      expect((await printed()).page()).toContain("<h4>Agenda</h4>");
    });

    it("leaves no embed syntax behind", async () => {
      expect((await printed()).page()).not.toContain("![[Kickoff]]");
    });
  });

  describe("when a note has a diagram and a sketch", () => {
    const printed = async () => {
      const c = await setup(false);
      await withNotes(c, "# Agenda\n\n```mermaid\nflowchart LR\n```\n\n![[s.tldr]]\n");
      c.store.addSketch("s.tldr", "{}");
      c.files.add("P/sketches/s.tldr", "{}");
      const tldrawPng = vi.fn(async () => PNG);
      const result = await pdf(c, { png: tldrawPng });
      const text = result.page();
      return { notes: text.slice(text.indexOf("<h2>Notes</h2>")), tldrawPng };
    };

    it("keeps the Mermaid fence as an SVG picture", async () => {
      expect((await printed()).notes.match(/<img src="data:image\/svg\+xml;base64,/g)).toHaveLength(1);
    });

    it("rasterizes the tldraw embed", async () => {
      expect((await printed()).notes).toContain(`<img src="${pngUrl}"`);
    });

    it("renders the sketch twice: once for the note's embed, once for the Sketches section", async () => {
      expect((await printed()).tldrawPng).toHaveBeenCalledTimes(2);
    });
  });

  describe("when note pictures would make it too large", () => {
    const printed = async () => {
      const c = await setup(false);
      await withNotes(c, "# Agenda\n\n![[s.tldr]]\n");
      c.store.addSketch("s.tldr", "{}");
      c.files.add("P/sketches/s.tldr", "{}");
      return pdf(c, { png: hugePng });
    };

    it("still prints", async () => {
      expect((await printed()).renderer.pages).toHaveLength(1);
    });

    it("drops the note picture first, leaving a placeholder", async () => {
      expect((await printed()).page()).toContain("Embedded: s.tldr (not included)");
    });

    it("keeps the module diagrams", async () => {
      expect((await printed()).page()).toContain(SVG_IMG);
    });
  });
});

describe("Drawing the sketches", () => {
  const drawn = async (exportWith: (ports: ReturnType<typeof input> & { pdf: RecordingPdfRenderer }) => Promise<unknown>) => {
    const ports = { ...input(await withSketches()), pdf: new RecordingPdfRenderer() };
    await exportWith(ports);
    return ports.sketches;
  };

  describe("when the report is a note", () => {
    it("asks for no PNG", async () => {
      expect((await drawn(exportReportNote)).pngSnapshots).toEqual([]);
    });
  });

  describe("when the report is a PDF", () => {
    it("asks for no SVG", async () => {
      expect((await drawn(exportReportPdf)).svgSnapshots).toEqual([]);
    });
  });
});

describe("Choosing what goes in the report", () => {
  const chosen = withSketches;
  const svg = async () => "<svg/>";

  describe("when no choice has been made", () => {
    it.each(["### Flow (Mermaid)", "### Context (PlantUML)", "### A", "### Map"])("includes %s", async (title) => {
      const c = await chosen();
      await note(c, { svg: svg });
      expect(c.store.text("Architecture report.md")).toContain(title);
    });
  });

  describe("when a diagram and a sketch are taken out", () => {
    const takenOut = async () => {
      const c = await chosen();
      c.store.takeOut("context.puml");
      c.store.takeOut("map.tldr");
      return c;
    };

    it("keeps the others in the note", async () => {
      const c = await takenOut();
      await note(c, { svg: svg });
      expect(c.store.text("Architecture report.md")).toContain("### Flow (Mermaid)");
    });

    it("leaves the diagram out of the note", async () => {
      const c = await takenOut();
      await note(c, { svg: svg });
      expect(c.store.text("Architecture report.md")).not.toContain("Context (PlantUML)");
    });

    it("leaves the sketch out of the note", async () => {
      const c = await takenOut();
      await note(c, { svg: svg });
      expect(c.store.text("Architecture report.md")).not.toContain("### Map");
    });

    it("leaves the diagram out of the PDF", async () => {
      const c = await takenOut();
      const { page } = await pdf(c, { png: async () => PNG });
      expect(page()).not.toContain("Context");
    });

    it("leaves the sketch out of the PDF", async () => {
      const c = await takenOut();
      const { page } = await pdf(c, { png: async () => PNG });
      expect(page()).not.toContain(">Map<");
    });

    it("keeps the others in the PDF", async () => {
      const c = await takenOut();
      const { page } = await pdf(c, { png: async () => PNG });
      expect(page()).toContain("Flow");
    });

    it("leaves the diagram out of the portable file", async () => {
      const c = await takenOut();
      const text = await portable(c, { svg });
      expect(text).not.toContain("Context (PlantUML)");
    });

    it("leaves the sketch out of the portable file", async () => {
      const c = await takenOut();
      const text = await portable(c, { svg });
      expect(text).not.toContain("### Map");
    });

    it("keeps the others in the portable file", async () => {
      const c = await takenOut();
      const text = await portable(c, { svg });
      expect(text).toContain("### Flow (Mermaid)");
    });
  });

  describe("when everything is taken out of a section", () => {
    const takenOut = async () => {
      const c = await chosen();
      for (const name of ["flow.mmd", "context.puml"]) c.store.takeOut(name);
      for (const name of ["a.tldr", "map.tldr"]) c.store.takeOut(name);
      await note(c, { svg: svg });
      return c.store.text("Architecture report.md")!;
    };

    it("leaves the Diagrams section out", async () => {
      expect(await takenOut()).not.toContain("(Mermaid)");
    });

    it("leaves the Sketches section out", async () => {
      expect(await takenOut()).not.toContain("### A");
    });
  });
});

describe("Rendering sketches in the PDF", () => {
  describe("when every sketch renders", () => {
    const printed = async (render: () => Promise<ArrayBuffer> = async () => PNG) => {
      const c = await withSketches();
      const tldrawPng = vi.fn(render);
      const { page } = await pdf(c, { png: tldrawPng });
      return { page: page(), section: sectionOf(page(), "<h2>Sketches</h2>", "</main>"), tldrawPng };
    };

    it("draws the first as a PNG", async () => {
      expect((await printed()).section).toContain(`<img src="${pngUrl}" alt="A">`);
    });

    it("draws the second as a PNG", async () => {
      expect((await printed()).section).toContain(`<img src="${pngUrl}" alt="Map">`);
    });

    it("hands the renderer the sketch's snapshot", async () => {
      expect((await printed()).tldrawPng).toHaveBeenCalledWith({ document: {} });
    });

    it("gives the PNGs no size when it can't be read", async () => {
      expect((await printed()).section).not.toContain("width=");
    });

    it("puts the Sketches after the decisions", async () => {
      const { page } = await printed();
      expect(page.indexOf("<h2>Architecture decisions</h2>")).toBeLessThan(page.indexOf("<h2>Sketches</h2>"));
    });
  });

  describe("when the PNG has a size", () => {
    it("sizes it at the sketch's 1x size", async () => {
      const c = await withSketches();
      const { page } = await pdf(c, { png: async () => pngHeader(1200, 800) });
      expect(sectionOf(page(), "<h2>Sketches</h2>", "</main>")).toMatch(/<img src="data:image\/png;base64,[^"]+" alt="A" width="600" height="400">/);
    });
  });

  describe("when the renderer gives nothing", () => {
    const printed = async () => {
      const c = await withSketches();
      return (await pdf(c, { png: async () => null })).page();
    };

    it("shows a placeholder for the first", async () => {
      expect(await printed()).toContain('<h3>A</h3>\n<p class="muted">Sketch could not be rendered: A</p>');
    });

    it("shows a placeholder for the second", async () => {
      expect(await printed()).toContain('<h3>Map</h3>\n<p class="muted">Sketch could not be rendered: Map</p>');
    });
  });

  describe("when the renderer throws", () => {
    const printed = async () => {
      const c = await withSketches();
      return (await pdf(c, { png: async () => { throw new Error("timeout"); } })).page();
    };

    it("shows a placeholder for each sketch", async () => {
      const page = await printed();
      expect([page.includes("Sketch could not be rendered: A"), page.includes("Sketch could not be rendered: Map")]).toEqual([true, true]);
    });

    it("includes no image in the section", async () => {
      expect(sectionOf(await printed(), "<h2>Sketches</h2>", "</main>")).not.toContain("<img");
    });
  });

  describe("when sketch pictures would make it too large", () => {
    const printed = async () => {
      const c = await setup(true);
      c.store.addSketch("a.tldr", '{"document":{}}');
      return pdf(c, { png: hugePng });
    };

    it("still prints", async () => {
      expect((await printed()).renderer.pages).toHaveLength(1);
    });

    it("drops the sketch picture, leaving a placeholder", async () => {
      expect((await printed()).page()).toContain('<p class="muted">Sketch could not be rendered: A</p>');
    });

    it("keeps the Diagrams module's images", async () => {
      expect(sectionOf((await printed()).page(), "<h2>Diagrams</h2>", "<h2>Sketches</h2>")).toContain(SVG_IMG);
    });
  });
});

describe("Staging the budget for a large PDF", () => {
  const block = [
    { kind: "picture" as const, alt: "p", url: "data:p", placeholder: "Embedded: p (not included)" },
    { kind: "image" as const, alt: "d", url: "data:d", embed: null, lang: "mermaid", source: "x" },
  ];
  const noteItem = { title: "N", missing: false, embed: null, blocks: block };
  const diagram = { diagram: { fileName: "a.mmd", title: "A", type: "mermaid", updatedAt: 0, source: "x" }, imageUrl: "data:m", embed: null };
  const sketch = { title: "S", url: "data:s", embed: null };
  const stages = () => budgetStages([noteItem], [diagram], [sketch]).map((s) => [...s.notes[0].blocks.map((b) => ("url" in b ? b.url : null)), s.sketches[0].url, s.diagrams[0].imageUrl]);

  it.each([
    [0, "keeps every picture", ["data:p", "data:d", "data:s", "data:m"]],
    [1, "drops note and sketch pictures", [null, "data:d", null, "data:m"]],
    [2, "then drops note diagrams", [null, null, null, "data:m"]],
    [3, "then drops module diagrams", [null, null, null, null]],
  ])("in stage %i it %s", (index, _what, expected) => {
    expect(stages()[index]).toEqual(expected);
  });
});

describe("Building the portable report", () => {
  const images = (markdown: string) => markdown.match(/!\[[^\]]*\]\(data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+\)/g) ?? [];

  describe("when Kroki is on", () => {
    it("inlines every diagram as an image", async () => {
      expect(images(await portable(await setup(true)))).toHaveLength(2);
    });

    it("has nothing for Obsidian", async () => {
      expect(await portable(await setup(true))).not.toContain("![[");
    });

    it("has no front matter", async () => {
      expect((await portable(await setup(true))).startsWith("---")).toBe(false);
    });

    it("has no CSS class", async () => {
      expect(await portable(await setup(true))).not.toContain("cssclasses");
    });

    it("titles the report with the project name", async () => {
      expect(await portable(await setup(true))).toContain("# Payments");
    });

    it("has no Mermaid fence", async () => {
      expect(await portable(await setup(true))).not.toContain("```mermaid");
    });
  });

  describe("when it is built", () => {
    const built = async () => {
      const c = await setup(true);
      c.store.addSketch("a.tldr", '{"document":{}}');
      await portable(c, { svg: async () => "<svg>t</svg>" });
      return c;
    };

    it("writes no report note to the vault", async () => {
      expect((await built()).store.text(REPORT_NOTE)).toBeUndefined();
    });

    it("writes no sketch asset", async () => {
      expect((await built()).store.text("report-assets/a.tldr.svg")).toBeUndefined();
    });

    it("writes no diagram asset", async () => {
      expect((await built()).store.text("report-assets/context.puml.svg")).toBeUndefined();
    });
  });

  describe("when a diagram can't be rendered, as with a Kroki type while Kroki is off", () => {
    it("inlines only the diagrams that can", async () => {
      expect(images(await portable(await setup(false)))).toHaveLength(1);
    });

    it("keeps the fenced source of the others", async () => {
      expect(await portable(await setup(false))).toContain("```plantuml\n@startuml\nA->B\n@enduml\n```");
    });
  });

  describe("when the project has sketches", () => {
    const built = async () => {
      const c = await withSketches();
      return portable(c, { svg: async (snapshotValue: unknown) => ((snapshotValue as { document: { map?: boolean } }).document.map ? null : "<svg>a</svg>") });
    };

    it("inlines a rendered sketch as an image under its title", async () => {
      expect(await built()).toContain(`### A\n\n![A](data:image/svg+xml;base64,${Buffer.from("<svg>a</svg>").toString("base64")})`);
    });

    it("says when a sketch could not be rendered", async () => {
      expect(await built()).toContain("### Map\n\n_Sketch could not be rendered: Map_");
    });

    it("has nothing for Obsidian", async () => {
      expect(await built()).not.toContain("![[");
    });
  });

  describe("when the report includes notes", () => {
    const built = async () => {
      const c = await setup(false);
      await withNotes(c, "# Agenda\n\n- one\n");
      return portable(c);
    };

    it("includes each note's title", async () => {
      expect(await built()).toContain("### Kickoff");
    });

    it("includes its content, demoting its headings", async () => {
      expect(await built()).toContain("#### Agenda");
    });

    it("includes its body", async () => {
      expect(await built()).toContain("- one");
    });

    it("has no link to a vault note", async () => {
      expect(await built()).not.toContain("![[Kickoff]]");
    });
  });

  describe("when a title has brackets", () => {
    it("keeps them out of the image text", async () => {
      const c = await setup(false);
      c.store.addSketch("a[1].tldr", '{"document":{}}');
      expect(await portable(c, { svg: async () => "<svg/>" })).toMatch(/!\[A1\]\(data:image\/svg\+xml/);
    });
  });
});

describe("Building the report PDF", () => {
  const built = async () => {
    const c = await setup(true);
    const bytes = await buildReportPdf({ ...input(c), pdf: recordingPdf().renderer });
    return { c, bytes };
  };

  it("returns the PDF bytes", async () => {
    expect(new Uint8Array((await built()).bytes)).toEqual(new Uint8Array([37, 80, 68, 70]));
  });

  it("writes no file", async () => {
    expect((await built()).c.store.written.get(REPORT_PDF)).toBeUndefined();
  });

  it("gives exportReportPdf the same bytes to write", async () => {
    const { c, bytes } = await built();
    await pdf(c);
    expect(new Uint8Array(c.store.written.get(REPORT_PDF) as ArrayBuffer)).toEqual(new Uint8Array(bytes));
  });
});
