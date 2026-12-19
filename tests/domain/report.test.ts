import { describe, expect, it } from "vitest";
import { buildReport, escapeHtml, pngDimensions, pngPicture, reportNote, svgToDataUrl, type ReportDiagram } from "../../src/domain/report";
import { pngHeader } from "../support/png";
import { summarize } from "../../src/domain/summary";
import { emptySnapshot, sampleAdr } from "../support/fixtures";
import { blankPrinciple, type Principle } from "../../src/principles/model/principles";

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

/** Builds a report of the fixture project, with the diagrams, notes and sketches a test gives it. */
const report = (format: "md" | "html", options: { snapshot?: ReturnType<typeof fixture>; diagrams?: ReportDiagram[]; notes?: Parameters<typeof buildReport>[5]; sketches?: Parameters<typeof buildReport>[6] } = {}) => {
  const snapshot = options.snapshot ?? fixture();
  return buildReport(format, summarize("P", snapshot), snapshot, options.diagrams ?? [], AT, options.notes, options.sketches);
};

describe("Writing a risk into the report", () => {
  const snapshot = () => {
    const data = fixture();
    data.risks.items = [{
      id: "RSK-001", name: "Lock-in", description: "The vendor may disappear and we lose everything", category: "technical", admPhase: "G",
      initialEffect: "marginal", initialFrequency: "occasional", mitigation: "", residualEffect: "marginal", residualFrequency: "occasional",
      owner: "", status: "identified", adrIds: [], notes: "Review in Q3",
    }];
    return data;
  };

  describe.each(["md", "html"] as const)("when the format is %s", (format) => {
    it("includes the risk's description", () => {
      expect(report(format, { snapshot: snapshot() })).toContain("The vendor may disappear and we lose everything");
    });

    it("includes the risk's notes", () => {
      expect(report(format, { snapshot: snapshot() })).toContain("Notes: Review in Q3");
    });
  });
});

describe("Writing a decision with headings in its text into the Markdown report", () => {
  const lines = () => {
    const snapshot = fixture();
    snapshot.adrs = [sampleAdr({ alternatives: "### Option A\nfoo\n\n```\n### not touched\n```\n\n#### Option B" })];
    return report("md", { snapshot }).split("\n");
  };

  it("does not let a ### heading line become a heading of the report", () => {
    expect(lines()).not.toContain("### Option A");
  });

  it("does not let a #### heading line become a heading of the report", () => {
    expect(lines()).not.toContain("#### Option B");
  });

  it("leaves a heading line inside a code fence as it is", () => {
    expect(lines()).toContain("### not touched");
  });

  it("escapes the ### heading line", () => {
    expect(lines().join("\n")).toContain("\\### Option A");
  });

  it("escapes the #### heading line", () => {
    expect(lines().join("\n")).toContain("\\#### Option B");
  });
});

describe("Building the report", () => {
  describe("when it is a Markdown report with a diagram", () => {
    it("keeps the app's section order", () => {
      const md = report("md", { diagrams: [diagram("mermaid", "graph TD\nA-->B\n")] });
      expect(md.split("\n").filter((line) => /^#{1,2} /.test(line))).toEqual([
        "# Payments", "## Needs attention", "## Architecture", "## Quality attributes", "## Requirements",
        "## Risk register", "## Architecture decisions", "## Diagrams",
      ]);
    });
  });

  describe("when it has rendered and unrendered diagrams", () => {
    const diagrams = () => [diagram("mermaid", "graph TD\nA-->B\n"), diagram("plantuml", "@startuml\nA->B\n@enduml\n", { imageUrl: svgToDataUrl("<svg/>"), embed: "P/report-assets/flow.svg" })];

    it("matches the Markdown snapshot", () => {
      expect(report("md", { diagrams: diagrams() })).toMatchSnapshot();
    });

    it("matches the HTML snapshot", () => {
      expect(report("html", { diagrams: diagrams() })).toMatchSnapshot();
    });
  });

  describe("when the project has a table cell with a pipe", () => {
    it("escapes the pipe in Markdown", () => {
      expect(report("md")).toContain("Payments \\| Gateway");
    });
  });

  describe("when a decision's title has hostile text", () => {
    it("does not put a script element in the HTML", () => {
      expect(report("html")).not.toContain("<script>alert(1)</script>");
    });

    it("escapes the text in the HTML", () => {
      expect(report("html")).toContain("Use &lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot;");
    });
  });

  describe("when escaping HTML", () => {
    it("escapes tags, quotes and ampersands", () => {
      expect(escapeHtml(`<a href="x">&</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;");
    });
  });

  describe("when a Markdown report has diagrams", () => {
    const md = () => report("md", { diagrams: [
      diagram("mermaid", "graph TD\n%% ``` inside\nA-->B"),
      diagram("plantuml", "@startuml\n@enduml", { embed: "P/report-assets/flow.svg" }),
    ] });

    it("fences the source with a fence longer than any backtick run in it", () => {
      expect(md()).toContain("````mermaid\ngraph TD\n%% ``` inside\nA-->B\n````");
    });

    it("embeds a rendered SVG", () => {
      expect(md()).toContain("![[P/report-assets/flow.svg]]");
    });
  });

  describe("when an HTML report has diagrams", () => {
    const html = () => report("html", { diagrams: [
      diagram("plantuml", "@startuml\n@enduml", { imageUrl: svgToDataUrl("<svg/>") }),
      diagram("d2", "a -> b"),
    ] });

    it("shows a rendered image as a data URL", () => {
      expect(html()).toContain(`<img src="data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}"`);
    });

    it("shows the escaped source of a diagram that was not rendered", () => {
      expect(html()).toContain("Diagram could not be rendered. Source:</p><pre>a -&gt; b</pre>");
    });
  });

  describe("when the report is HTML", () => {
    it("carries a content security policy that blocks scripts and remote loads", () => {
      expect(report("html")).toContain(
        `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">`,
      );
    });
  });
});

describe("Wrapping the report as a note", () => {
  it("adds front matter with the time and the report's CSS class", () => {
    expect(reportNote("# Payments\n", AT_UTC)).toBe("---\ngenerated: 2026-11-29T12:00:00.000Z\ncssclasses: [architect-report]\n---\n\n# Payments\n");
  });
});

describe("Writing the notes section", () => {
  const htmlNotes = [
    { title: "Kickoff", missing: false, embed: null, blocks: [{ kind: "h4" as const, text: "Agenda" }, { kind: "list" as const, items: ["one", "two"], ordered: true }, { kind: "picture" as const, alt: "x", url: null, placeholder: "Embedded: x (not included)" }, { kind: "p" as const, text: "<script>alert(1)</script>" }] },
    { title: "Gone", missing: true, embed: null, blocks: [] },
  ];
  // The Markdown export embeds each note and converts nothing.
  const mdNotes = [
    { title: "Kickoff", missing: false, embed: "notes/Kickoff", blocks: [] },
    { title: "Gone", missing: true, embed: null, blocks: [] },
  ];

  describe("when the Markdown report has notes", () => {
    const md = () => report("md", { diagrams: [diagram("mermaid", "graph TD\nA-->B\n")], notes: mdNotes });

    it("embeds each note and marks a missing one", () => {
      expect(md()).toContain("## Notes\n\n### Kickoff\n\n![[notes/Kickoff]]\n\n_Missing note: Gone_");
    });

    it("comes after Diagrams", () => {
      expect(md().indexOf("## Diagrams")).toBeLessThan(md().indexOf("## Notes"));
    });
  });

  describe("when the HTML report has notes", () => {
    const html = () => report("html", { notes: htmlNotes });

    it("has a Notes heading", () => {
      expect(html()).toContain("<h2>Notes</h2>");
    });

    it("has a heading for each note", () => {
      expect(html()).toContain("<h3>Kickoff</h3>");
    });

    it("writes a converted heading block", () => {
      expect(html()).toContain("<h4>Agenda</h4>");
    });

    it("writes an ordered list block", () => {
      expect(html()).toContain("<ol><li>one</li><li>two</li></ol>");
    });

    it("writes a picture that has no image as its placeholder", () => {
      expect(html()).toContain('<p class="muted">Embedded: x (not included)</p>');
    });

    it("escapes the text of a paragraph block", () => {
      expect(html()).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    });

    it("does not put a script element in the report", () => {
      expect(html()).not.toContain("<script>");
    });

    it("marks a missing note", () => {
      expect(html()).toContain('<p class="muted">Missing note: Gone</p>');
    });
  });

  describe("when a picture is rendered", () => {
    const html = () => report("html", { notes: [{ title: "Pics", missing: false, embed: null, blocks: [{ kind: "picture" as const, alt: 'say "hi" <b>', url: "data:image/png;base64,iVBORw==", placeholder: "Embedded: x (not included)" }] }] });

    it("writes it as a figure with escaped alt text", () => {
      expect(html()).toContain('<figure><img src="data:image/png;base64,iVBORw==" alt="say &quot;hi&quot; &lt;b&gt;"></figure>');
    });

    it("leaves out the placeholder", () => {
      expect(html()).not.toContain("Embedded: x (not included)");
    });
  });

  describe("when pictures have dimensions", () => {
    const picture = (width?: number, height?: number) => ({ kind: "picture" as const, alt: "s", url: "data:image/png;base64,AA==", placeholder: "x", width, height });
    const html = () => report("html", { notes: [{ title: "Pics", missing: false, embed: null, blocks: [picture(600, 400), picture(0, 400), picture(1.5, Number.NaN), picture(Infinity, -2)] }] });

    it("gives a picture with valid dimensions width and height attributes", () => {
      expect(html()).toContain('<figure><img src="data:image/png;base64,AA==" alt="s" width="600" height="400"></figure>');
    });

    it("gives only the height when the width is invalid", () => {
      expect(html()).toContain('<figure><img src="data:image/png;base64,AA==" alt="s" height="400"></figure>');
    });

    it("gives none when both are invalid", () => {
      expect(html().match(/<figure><img src="data:image\/png;base64,AA==" alt="s"><\/figure>/g)).toHaveLength(2);
    });

    it("keeps the aspect ratio of sized pictures when max-width or max-height shrinks them", () => {
      expect(html()).toMatch(/figure img \{[^}]*height: auto;[^}]*object-fit: contain;/);
    });
  });

  describe("when no notes are in the report", () => {
    it("omits the section", () => {
      expect(report("md")).not.toContain("## Notes");
    });
  });
});

describe("Writing a note's content into the HTML report", () => {
  describe("when the note's first heading repeats its title", () => {
    const html = () => report("html", { notes: [{ title: "Platform sync", missing: false, embed: null, blocks: [{ kind: "h4" as const, text: "platform sync" }, { kind: "h4" as const, text: "Agenda" }] }] });

    it("keeps the note's own heading", () => {
      expect(html()).toContain("<h3>Platform sync</h3>");
    });

    it("drops the repeated heading", () => {
      expect(html()).not.toContain("<h4>platform sync</h4>");
    });

    it("keeps the other headings", () => {
      expect(html()).toContain("<h4>Agenda</h4>");
    });
  });

  describe("when a quote or callout has line breaks", () => {
    it("keeps them, escaping the text", () => {
      const html = report("html", { notes: [{ title: "N", missing: false, embed: null, blocks: [{ kind: "p" as const, text: "first <b>\nsecond", muted: true }] }] });
      expect(html).toContain('<p class="muted">first &lt;b&gt;<br>second</p>');
    });
  });
});

describe("Writing the sketches section", () => {
  const notes = [{ title: "Kickoff", missing: false, embed: "notes/Kickoff", blocks: [] }];

  describe("when the Markdown report has embedded sketches", () => {
    const md = () => report("md", {
      diagrams: [diagram("mermaid", "graph TD\nA-->B\n")],
      notes,
      sketches: [
        { title: "Context", url: null, embed: "P/report-assets/context.tldr.svg" },
        { title: "Map", url: null, embed: "P/report-assets/map.tldr.svg" },
      ],
    });

    it("has one heading and embed per sketch", () => {
      expect(md()).toContain("## Sketches\n\n### Context\n\n![[P/report-assets/context.tldr.svg]]\n\n### Map\n\n![[P/report-assets/map.tldr.svg]]");
    });

    it("comes after Diagrams", () => {
      expect(md().indexOf("## Diagrams")).toBeLessThan(md().indexOf("## Sketches"));
    });

    it("comes before Notes", () => {
      expect(md().indexOf("## Sketches")).toBeLessThan(md().indexOf("## Notes"));
    });
  });

  describe("when the Markdown report has a rendered picture, which is what a portable report carries", () => {
    const url = svgToDataUrl("<svg/>");
    const md = () => report("md", {
      diagrams: [{ diagram: diagram("mermaid", "graph TD\nA-->B\n").diagram, imageUrl: url, embed: null }],
      sketches: [{ title: "Map [v2]", url, embed: null }],
    });

    it("writes the sketch as a Markdown image with the brackets removed from its alt text", () => {
      expect(md()).toContain(`### Map [v2]\n\n![Map v2](${url})`);
    });

    it("writes the diagram as a Markdown image", () => {
      expect(md()).toContain(`](${url})`);
    });

    it("leaves out the diagram's source", () => {
      expect(md()).not.toContain("```mermaid");
    });

    it("writes no embeds", () => {
      expect(md()).not.toContain("![[");
    });
  });

  describe("when a sketch has no embed in Markdown", () => {
    it("writes a placeholder line", () => {
      expect(report("md", { sketches: [{ title: "Context", url: null, embed: null }] })).toContain("### Context\n\n_Sketch could not be rendered: Context_");
    });
  });

  describe("when the HTML report has sketches", () => {
    const html = () => report("html", { notes, sketches: [
      { title: 'A "b" <c>', url: "data:image/svg+xml;base64,PHN2Zy8+", embed: null },
      { title: "<script>x</script>", url: null, embed: null },
    ] });

    it("writes a rendered sketch as a figure with escaped title and alt text", () => {
      expect(html()).toContain("<h2>Sketches</h2>\n<h3>A &quot;b&quot; &lt;c&gt;</h3>\n<figure><img src=\"data:image/svg+xml;base64,PHN2Zy8+\" alt=\"A &quot;b&quot; &lt;c&gt;\"></figure>");
    });

    it("writes an escaped placeholder for one that could not be rendered", () => {
      expect(html()).toContain('<p class="muted">Sketch could not be rendered: &lt;script&gt;x&lt;/script&gt;</p>');
    });

    it("does not put a script element in the report", () => {
      expect(html()).not.toContain("<script>");
    });

    it("comes before Notes", () => {
      expect(html().indexOf("<h2>Sketches</h2>")).toBeLessThan(html().indexOf("<h2>Notes</h2>"));
    });
  });

  describe("when the project has no sketches", () => {
    it("omits the section from the Markdown report", () => {
      expect(report("md", { sketches: [] })).not.toContain("## Sketches");
    });

    it("omits the section from the HTML report", () => {
      expect(report("html")).not.toContain("Sketches");
    });
  });
});

describe("Reading a PNG picture", () => {
  describe("when the bytes are a PNG header", () => {
    it("reads the pixel size from the IHDR chunk", () => {
      expect(pngDimensions(pngHeader(2400, 1600))).toEqual({ width: 2400, height: 1600 });
    });
  });

  describe("when the bytes are not a PNG header", () => {
    const notPng = new Uint8Array(pngHeader(10, 10));
    notPng[1] = 0;
    const notIhdr = new Uint8Array(pngHeader(10, 10));
    notIhdr[12] = 0;

    it.each([
      ["too short to be one", new Uint8Array([1, 2, 3]).buffer],
      ["cut off before the size", pngHeader(10, 10).slice(0, 23)],
      ["missing the PNG signature", notPng.buffer],
      ["missing the IHDR chunk", notIhdr.buffer],
      ["a zero width", pngHeader(0, 10)],
    ])("reads no size from bytes that are %s", (_case, bytes) => {
      expect(pngDimensions(bytes)).toBeNull();
    });
  });

  describe("when making a picture from a PNG", () => {
    it("is a data URL sized at the drawing's 1x size", () => {
      const png = pngHeader(2400, 1601);
      expect(pngPicture(png, 2)).toEqual({ url: `data:image/png;base64,${Buffer.from(new Uint8Array(png)).toString("base64")}`, width: 1200, height: 801 });
    });

    it("is a data URL with no size when the bytes are not a PNG", () => {
      expect(pngPicture(new Uint8Array([1, 2, 3]).buffer, 2)).toEqual({ url: "data:image/png;base64,AQID" });
    });
  });
});

describe("Writing the principles section", () => {
  const aPrinciple = (overrides: Partial<Principle> = {}): Principle => ({ ...blankPrinciple([]), name: "Buy before build", statement: "Prefer products.", ...overrides });

  describe("when the report has no principles", () => {
    it("has no Principles section", () => {
      const snapshot = emptySnapshot();
      expect(buildReport("md", summarize("P", snapshot), snapshot, [])).not.toContain("## Principles");
    });
  });

  describe("when the report has a principle", () => {
    const snapshot = () => {
      const data = emptySnapshot();
      data.adrs = [sampleAdr()];
      data.principles.items = [aPrinciple({ category: "data", owner: "Platform", rationale: "Cheaper.", links: [{ kind: "decision", id: "0001" }] })];
      return data;
    };
    const markdown = () => buildReport("md", summarize("P", snapshot()), snapshot(), []);

    it("counts it in the summary", () => {
      expect(summarize("P", snapshot()).counts.principles).toBe(1);
    });

    it("has a Principles section", () => {
      expect(markdown()).toContain("## Principles");
    });

    it("has a heading for the principle", () => {
      expect(markdown()).toContain("### PRN-001 Buy before build");
    });

    it("gives its category, status, owner and decisions", () => {
      expect(markdown()).toContain("Category: Data · Status: Proposed · Owner: Platform · Decisions: ");
    });

    it("gives its statement", () => {
      expect(markdown()).toContain("Prefer products.");
    });

    it("gives its rationale", () => {
      expect(markdown()).toContain("Cheaper.");
    });

    it("comes before the architecture", () => {
      const text = markdown();
      expect(text.indexOf("## Principles")).toBeLessThan(text.indexOf("## Architecture"));
    });
  });
});
