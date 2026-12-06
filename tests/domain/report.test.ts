import { describe, expect, it } from "vitest";
import { buildReport, escapeHtml, pngDimensions, pngPicture, reportNote, svgToDataUrl, type ReportDiagram } from "../../src/domain/report";
import { pngHeader } from "../support/png";
import { summarize } from "../../src/domain/summary";
import { emptySnapshot, sampleAdr } from "../support/fixtures";

// Local noon, so the report's "generated" date (the user's local date) is 2026-11-29 in any time zone.
const AT = new Date(2026, 10, 29, 12, 0, 0);
// An instant that does not depend on the zone, for the note front matter's ISO timestamp.
const AT_UTC = new Date("2026-11-29T12:00:00.000Z");

function fixture() {
  const snapshot = emptySnapshot();
  snapshot.architecture = {
    primaryStyleId: "microservices", baselineStyleId: "", integrationPattern: "choreography",
    blocks: [
      { id: "b1", name: "Checkout", kind: "Service", responsibility: "Takes orders", technology: "Node", dependsOn: ["b2"], state: "retained", domain: "", change: "" },
      { id: "b2", name: "Payments | Gateway", kind: "Service", responsibility: "", technology: "", dependsOn: [], state: "retained", domain: "", change: "" },
    ],
  };
  snapshot.adrs = [sampleAdr({ id: "0001", fileName: "0001-a.md", title: "Use <script>alert(1)</script> & \"quotes\"" })];
  return snapshot;
}

const diagram = (type: string, source: string, extra: Partial<ReportDiagram> = {}): ReportDiagram => ({
  diagram: { fileName: `d.${type}`, title: "Flow", type, updatedAt: 1, source },
  imageUrl: null, embed: null, ...extra,
});

describe("buildReport free text", () => {
  it("includes each risk's description and notes", () => {
    const snapshot = fixture();
    snapshot.risks.items = [{
      id: "RSK-001", name: "Lock-in", description: "The vendor may disappear and we lose everything", category: "technical", admPhase: "G",
      initialEffect: "marginal", initialFrequency: "occasional", mitigation: "", residualEffect: "marginal", residualFrequency: "occasional",
      owner: "", status: "identified", adrIds: [], notes: "Review in Q3", 
    }];
    for (const format of ["md", "html"] as const) {
      const report = buildReport(format, summarize("P", snapshot), snapshot, [], AT);
      expect(report).toContain("The vendor may disappear and we lose everything");
      expect(report).toContain("Notes: Review in Q3");
    }
  });

  it("keeps a heading line in a decision's text from becoming a heading of the report, outside code fences only", () => {
    const snapshot = fixture();
    snapshot.adrs = [sampleAdr({ alternatives: "### Option A\nfoo\n\n```\n### not touched\n```\n\n#### Option B" })];
    const md = buildReport("md", summarize("P", snapshot), snapshot, [], AT);
    const lines = md.split("\n");
    expect(lines).not.toContain("### Option A");
    expect(lines).not.toContain("#### Option B");
    expect(lines).toContain("### not touched");
    expect(md).toContain("\\### Option A");
    expect(md).toContain("\\#### Option B");
  });
});

describe("buildReport", () => {
  it("keeps the app's section order", () => {
    const snapshot = fixture();
    const md = buildReport("md", summarize("P", snapshot), snapshot, [diagram("mermaid", "graph TD\nA-->B\n")], AT);
    const headings = md.split("\n").filter((line) => /^#{1,2} /.test(line));
    expect(headings).toEqual([
      "# Payments", "## Needs attention", "## Architecture", "## Quality attributes", "## Requirements",
      "## Risk register", "## Architecture decisions", "## Diagrams",
    ]);
  });

  it("matches the Markdown and HTML snapshots", () => {
    const snapshot = fixture();
    const summary = summarize("P", snapshot);
    const diagrams = [diagram("mermaid", "graph TD\nA-->B\n"), diagram("plantuml", "@startuml\nA->B\n@enduml\n", { imageUrl: svgToDataUrl("<svg/>"), embed: "P/report-assets/flow.svg" })];
    expect(buildReport("md", summary, snapshot, diagrams, AT)).toMatchSnapshot();
    expect(buildReport("html", summary, snapshot, diagrams, AT)).toMatchSnapshot();
  });

  it("escapes table pipes in Markdown and hostile text in HTML", () => {
    const snapshot = fixture();
    const summary = summarize("P", snapshot);
    expect(buildReport("md", summary, snapshot, [], AT)).toContain("Payments \\| Gateway");
    const html = buildReport("html", summary, snapshot, [], AT);
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("Use &lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot;");
    expect(escapeHtml(`<a href="x">&</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;");
  });

  it("fences diagram source with the fence rule and embeds rendered SVGs", () => {
    const snapshot = fixture();
    const summary = summarize("P", snapshot);
    const md = buildReport("md", summary, snapshot, [
      diagram("mermaid", "graph TD\n%% ``` inside\nA-->B"),
      diagram("plantuml", "@startuml\n@enduml", { embed: "P/report-assets/flow.svg" }),
    ], AT);
    expect(md).toContain("````mermaid\ngraph TD\n%% ``` inside\nA-->B\n````");
    expect(md).toContain("![[P/report-assets/flow.svg]]");
  });

  it("HTML shows images only as data URLs, else the source", () => {
    const snapshot = fixture();
    const summary = summarize("P", snapshot);
    const html = buildReport("html", summary, snapshot, [
      diagram("plantuml", "@startuml\n@enduml", { imageUrl: svgToDataUrl("<svg/>") }),
      diagram("d2", "a -> b"),
    ], AT);
    expect(html).toContain(`<img src="data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}"`);
    expect(html).toContain("Diagram could not be rendered. Source:</p><pre>a -&gt; b</pre>");
  });

  it("HTML carries a CSP that blocks scripts and remote loads", () => {
    const snapshot = fixture();
    const html = buildReport("html", summarize("P", snapshot), snapshot, [], AT);
    expect(html).toContain(
      `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">`,
    );
  });

  it("wraps the note with front matter", () => {
    expect(reportNote("# Payments\n", AT_UTC)).toBe("---\ngenerated: 2026-11-29T12:00:00.000Z\ncssclasses: [architect-report]\n---\n\n# Payments\n");
  });
});

describe("notes section", () => {
  const htmlNotes = [
    { title: "Kickoff", missing: false, embed: null, blocks: [{ kind: "h4" as const, text: "Agenda" }, { kind: "list" as const, items: ["one", "two"], ordered: true }, { kind: "picture" as const, alt: "x", url: null, placeholder: "Embedded: x (not included)" }, { kind: "p" as const, text: "<script>alert(1)</script>" }] },
    { title: "Gone", missing: true, embed: null, blocks: [] },
  ];
  // The Markdown export embeds each note and converts nothing.
  const mdNotes = [
    { title: "Kickoff", missing: false, embed: "notes/Kickoff", blocks: [] },
    { title: "Gone", missing: true, embed: null, blocks: [] },
  ];

  it("embeds notes in the Markdown report, after Diagrams", () => {
    const snapshot = fixture();
    const md = buildReport("md", summarize("P", snapshot), snapshot, [diagram("mermaid", "graph TD\nA-->B\n")], AT, mdNotes);
    expect(md).toContain("## Notes\n\n### Kickoff\n\n![[notes/Kickoff]]\n\n_Missing note: Gone_");
    expect(md.indexOf("## Diagrams")).toBeLessThan(md.indexOf("## Notes"));
  });

  it("writes converted, escaped note blocks in the HTML report", () => {
    const snapshot = fixture();
    const html = buildReport("html", summarize("P", snapshot), snapshot, [], AT, htmlNotes);
    expect(html).toContain("<h2>Notes</h2>");
    expect(html).toContain("<h3>Kickoff</h3>");
    expect(html).toContain("<h4>Agenda</h4>");
    expect(html).toContain("<ol><li>one</li><li>two</li></ol>");
    expect(html).toContain('<p class="muted">Embedded: x (not included)</p>');
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain('<p class="muted">Missing note: Gone</p>');
  });

  it("writes a rendered picture as an escaped figure in the HTML report", () => {
    const snapshot = fixture();
    const notes = [{ title: "Pics", missing: false, embed: null, blocks: [{ kind: "picture" as const, alt: 'say "hi" <b>', url: "data:image/png;base64,iVBORw==", placeholder: "Embedded: x (not included)" }] }];
    const html = buildReport("html", summarize("P", snapshot), snapshot, [], AT, notes);
    expect(html).toContain('<figure><img src="data:image/png;base64,iVBORw==" alt="say &quot;hi&quot; &lt;b&gt;"></figure>');
    expect(html).not.toContain("Embedded: x (not included)");
  });

  it("gives a picture with dimensions width and height attributes, and ignores invalid ones", () => {
    const snapshot = fixture();
    const picture = (width?: number, height?: number) => ({ kind: "picture" as const, alt: "s", url: "data:image/png;base64,AA==", placeholder: "x", width, height });
    const notes = [{ title: "Pics", missing: false, embed: null, blocks: [picture(600, 400), picture(0, 400), picture(1.5, Number.NaN), picture(Infinity, -2)] }];
    const html = buildReport("html", summarize("P", snapshot), snapshot, [], AT, notes);
    expect(html).toContain('<figure><img src="data:image/png;base64,AA==" alt="s" width="600" height="400"></figure>');
    expect(html).toContain('<figure><img src="data:image/png;base64,AA==" alt="s" height="400"></figure>');
    expect(html.match(/<figure><img src="data:image\/png;base64,AA==" alt="s"><\/figure>/g)).toHaveLength(2);
    // Sized pictures keep their aspect ratio when max-width or max-height shrinks them.
    expect(html).toMatch(/figure img \{[^}]*height: auto;[^}]*object-fit: contain;/);
  });

  it("omits the section when no notes are in the report", () => {
    const snapshot = fixture();
    expect(buildReport("md", summarize("P", snapshot), snapshot, [], AT)).not.toContain("## Notes");
  });
});

describe("note content in the HTML report", () => {
  it("drops a note's own title heading, which would repeat the note's h3", () => {
    const snapshot = fixture();
    const notes = [{ title: "Platform sync", missing: false, embed: null, blocks: [{ kind: "h4" as const, text: "platform sync" }, { kind: "h4" as const, text: "Agenda" }] }];
    const html = buildReport("html", summarize("P", snapshot), snapshot, [], AT, notes);
    expect(html).toContain("<h3>Platform sync</h3>");
    expect(html).not.toContain("<h4>platform sync</h4>");
    expect(html).toContain("<h4>Agenda</h4>");
  });

  it("keeps line breaks in quotes and callouts", () => {
    const snapshot = fixture();
    const notes = [{ title: "N", missing: false, embed: null, blocks: [{ kind: "p" as const, text: "first <b>\nsecond", muted: true }] }];
    const html = buildReport("html", summarize("P", snapshot), snapshot, [], AT, notes);
    expect(html).toContain('<p class="muted">first &lt;b&gt;<br>second</p>');
  });
});

describe("sketches section", () => {
  const notes = [{ title: "Kickoff", missing: false, embed: "notes/Kickoff", blocks: [] }];

  it("sits after Diagrams and before Notes, one heading per sketch", () => {
    const snapshot = fixture();
    const sketches = [
      { title: "Context", url: null, embed: "P/report-assets/context.tldr.svg" },
      { title: "Map", url: null, embed: "P/report-assets/map.tldr.svg" },
    ];
    const md = buildReport("md", summarize("P", snapshot), snapshot, [diagram("mermaid", "graph TD\nA-->B\n")], AT, notes, sketches);
    expect(md).toContain("## Sketches\n\n### Context\n\n![[P/report-assets/context.tldr.svg]]\n\n### Map\n\n![[P/report-assets/map.tldr.svg]]");
    expect(md.indexOf("## Diagrams")).toBeLessThan(md.indexOf("## Sketches"));
    expect(md.indexOf("## Sketches")).toBeLessThan(md.indexOf("## Notes"));
  });

  it("writes a rendered picture as a Markdown image, which is what a portable report carries", () => {
    const snapshot = fixture();
    const url = svgToDataUrl("<svg/>");
    const rendered: ReportDiagram = { diagram: diagram("mermaid", "graph TD\nA-->B\n").diagram, imageUrl: url, embed: null };
    const md = buildReport("md", summarize("P", snapshot), snapshot, [rendered], AT, [], [{ title: "Map [v2]", url, embed: null }]);
    expect(md).toContain(`### Map [v2]\n\n![Map v2](${url})`);
    expect(md).toContain(`](${url})`);
    expect(md).not.toContain("```mermaid");
    expect(md).not.toContain("![[");
  });

  it("writes a placeholder line in Markdown when a sketch has no embed", () => {
    const snapshot = fixture();
    const md = buildReport("md", summarize("P", snapshot), snapshot, [], AT, [], [{ title: "Context", url: null, embed: null }]);
    expect(md).toContain("### Context\n\n_Sketch could not be rendered: Context_");
  });

  it("writes escaped figures and placeholders in the HTML report", () => {
    const snapshot = fixture();
    const html = buildReport("html", summarize("P", snapshot), snapshot, [], AT, notes, [
      { title: 'A "b" <c>', url: "data:image/svg+xml;base64,PHN2Zy8+", embed: null },
      { title: "<script>x</script>", url: null, embed: null },
    ]);
    expect(html).toContain("<h2>Sketches</h2>\n<h3>A &quot;b&quot; &lt;c&gt;</h3>\n<figure><img src=\"data:image/svg+xml;base64,PHN2Zy8+\" alt=\"A &quot;b&quot; &lt;c&gt;\"></figure>");
    expect(html).toContain('<p class="muted">Sketch could not be rendered: &lt;script&gt;x&lt;/script&gt;</p>');
    expect(html).not.toContain("<script>");
    expect(html.indexOf("<h2>Sketches</h2>")).toBeLessThan(html.indexOf("<h2>Notes</h2>"));
  });

  it("omits the section when the project has no sketches", () => {
    const snapshot = fixture();
    expect(buildReport("md", summarize("P", snapshot), snapshot, [], AT, [], [])).not.toContain("## Sketches");
    expect(buildReport("html", summarize("P", snapshot), snapshot, [], AT)).not.toContain("Sketches");
  });
});

describe("PNG pictures", () => {
  it("reads a PNG's pixel size from its IHDR chunk", () => {
    expect(pngDimensions(pngHeader(2400, 1600))).toEqual({ width: 2400, height: 1600 });
  });

  it("returns null for bytes that are not a PNG header", () => {
    expect(pngDimensions(new Uint8Array([1, 2, 3]).buffer)).toBeNull();
    expect(pngDimensions(pngHeader(10, 10).slice(0, 23))).toBeNull();
    const notPng = new Uint8Array(pngHeader(10, 10));
    notPng[1] = 0;
    expect(pngDimensions(notPng.buffer)).toBeNull();
    const notIhdr = new Uint8Array(pngHeader(10, 10));
    notIhdr[12] = 0;
    expect(pngDimensions(notIhdr.buffer)).toBeNull();
    expect(pngDimensions(pngHeader(0, 10))).toBeNull();
  });

  it("makes a data URL sized at the drawing's 1x size", () => {
    const png = pngHeader(2400, 1601);
    expect(pngPicture(png, 2)).toEqual({ url: `data:image/png;base64,${Buffer.from(new Uint8Array(png)).toString("base64")}`, width: 1200, height: 801 });
    expect(pngPicture(new Uint8Array([1, 2, 3]).buffer, 2)).toEqual({ url: "data:image/png;base64,AQID" });
  });
});
