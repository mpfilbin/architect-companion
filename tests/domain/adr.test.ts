// tests/domain/adr.test.ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse, stringify } from "yaml";
import {
  adrFileName,
  adrIdFromFileName,
  applySupersede,
  blankAdr,
  nextAdrId,
  parseAdr,
  serializeAdr,
  titleFromFile,
  today,
} from "../../src/domain/adr";
import { sampleAdr } from "../support/fixtures";

const fixture = readFileSync(new URL("../fixtures/adr-app-generated.md", import.meta.url), "utf8");
const parseYaml = (text: string) => parse(text);
const stringifyYaml = (value: unknown) => stringify(value);

describe("parseAdr", () => {
  it("reads an app-generated file", () => {
    const { adr, problem } = parseAdr("0003-use-postgresql-for-the-ledger.md", fixture, parseYaml);
    expect(problem).toBeUndefined();
    expect(adr).toMatchObject({
      id: "0003",
      title: "Use PostgreSQL for the ledger",
      status: "accepted",
      date: "2026-02-14",
      supersedes: "0001",
      supersededBy: "",
      tags: ["data", "storage"],
      context: "We need ACID transactions.",
      decision: "Use PostgreSQL 16.",
      notes: "Revisit in Q3.",
      preamble: "",
      extraSections: [],
      extraFrontmatter: {},
    });
  });

  it("round-trips an app-generated file byte for byte", () => {
    const { adr } = parseAdr("0003-x.md", fixture, parseYaml);
    expect(serializeAdr(adr, stringifyYaml)).toBe(fixture);
  });

  it("accepts Obsidian-style block lists and numeric ids", () => {
    const raw = "---\nid: 7\ntitle: T\ntags:\n  - one\n  - two\n---\n\n## Context\n\nC\n";
    const { adr } = parseAdr("0007-t.md", raw, parseYaml);
    expect(adr.id).toBe("0007");
    expect(adr.tags).toEqual(["one", "two"]);
  });

  it("accepts comma-separated tags and Date values", () => {
    const raw = "---\ntags: a, b\ndate: x\n---\n";
    const { adr } = parseAdr("0001-x.md", raw, () => ({ tags: "a, b", date: new Date("2026-04-02T00:00:00Z") }));
    expect(adr.tags).toEqual(["a", "b"]);
    expect(adr.date).toBe("2026-04-02");
  });

  it("applies the app's defaults", () => {
    const { adr } = parseAdr("0012-pick-a-queue.md", "No frontmatter here.", parseYaml);
    expect(adr).toMatchObject({ id: "0012", title: "0012 Pick A Queue", status: "proposed", preamble: "No frontmatter here." });
    // No date is not today: a date made up on each read changes every day and keeps the decision from ever going stale.
    expect(adr.date).toBe("");
    expect(parseAdr("0012-pick-a-queue.md", "No frontmatter here.", parseYaml).adr.date).toBe("");
  });

  it("gives today's date on the user's clock, not the UTC date", () => {
    // Late evening on 6 December in a zone west of Greenwich is already 7 December in UTC.
    expect(today(new Date(2026, 11, 6, 23, 30))).toBe("2026-12-06");
    expect(today(new Date(2026, 0, 5, 0, 10))).toBe("2026-01-05");
  });

  it("reports invalid YAML but still returns an ADR", () => {
    const { adr, problem } = parseAdr("0002-x.md", "---\ntitle: [unclosed\n---\n", parseYaml);
    expect(problem).toMatch(/frontmatter/i);
    expect(adr.id).toBe("0002");
  });

  it("keeps unknown sections, preamble and frontmatter keys through a save", () => {
    const raw =
      "---\nid: \"0004\"\ntitle: \"T\"\nstatus: proposed\ndate: 2026-01-01\nsupersedes: \"\"\nsupersededBy: \"\"\ntags: []\nowner: alice\n---\n\nIntro text.\n\n## Context\n\nC\n\n## Risks\n\nR body\n";
    const { adr } = parseAdr("0004-t.md", raw, parseYaml);
    expect(adr.preamble).toBe("Intro text.");
    expect(adr.extraSections).toEqual([{ heading: "Risks", body: "R body" }]);
    expect(adr.extraFrontmatter).toEqual({ owner: "alice" });
    const out = serializeAdr({ ...adr, decision: "D" }, stringifyYaml);
    expect(out).toContain("owner: alice\n---\n");
    expect(out).toContain("\n\nIntro text.\n\n## Context\n\nC\n");
    expect(out).toContain("## Decision\n\nD\n");
    expect(out.endsWith("\n## Risks\n\nR body\n")).toBe(true);
  });

  it("parses a 1 MB hostile note in linear time", () => {
    const hostile = "---\n" + "a: b\n".repeat(50_000) + "x".repeat(200_000) + "\n## \n".repeat(100_000);
    const start = performance.now();
    parseAdr("0001-x.md", hostile, () => ({}));
    // Generous because CI runs this about five times slower than a laptop; a quadratic parse takes far longer still.
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe("serializeAdr", () => {
  it("quotes user text so it cannot inject YAML", () => {
    const out = serializeAdr(sampleAdr({ title: 'x"\nstatus: accepted', date: "2026-01-01\nevil: 1" }), stringifyYaml);
    const { adr } = parseAdr("0001-x.md", out, parseYaml);
    expect(adr.title).toBe('x"\nstatus: accepted');
    expect(adr.status).toBe("proposed");
    expect(adr.extraFrontmatter).toEqual({});
  });
});

describe("numbering and naming", () => {
  it("picks one past the highest numeric id", () => {
    expect(nextAdrId([])).toBe("0001");
    expect(nextAdrId([{ id: "0002" }, { id: "0010" }, { id: "draft" }])).toBe("0011");
  });
  it("builds file names", () => {
    expect(adrFileName("0003", "Use PostgreSQL!")).toBe("0003-use-postgresql.md");
  });
  it("derives titles from file names", () => {
    expect(titleFromFile("0003-use-postgresql.md")).toBe("0003 Use Postgresql");
    expect(titleFromFile("0003-use-v1.5.md")).toBe("0003 Use V1.5");
  });
  it("creates blank drafts", () => {
    expect(blankAdr("2026-11-28")).toMatchObject({ fileName: "", id: "", status: "proposed", date: "2026-11-28" });
  });
});

describe("applySupersede", () => {
  const old = sampleAdr();
  it("marks the superseded decision", () => {
    const next = sampleAdr({ id: "0002", fileName: "0002-y.md", supersedes: "0001" });
    expect(applySupersede(next, [old, next])).toMatchObject({ fileName: old.fileName, status: "superseded", supersededBy: "0002" });
  });
  it("does nothing when already superseded, self-referencing or unset", () => {
    expect(applySupersede(sampleAdr({ id: "0002", fileName: "0002-y.md" }), [old])).toBeNull();
    expect(applySupersede(sampleAdr({ supersedes: "0001" }), [old])).toBeNull();
    const done = sampleAdr({ status: "superseded" });
    expect(applySupersede(sampleAdr({ id: "0002", fileName: "0002-y.md", supersedes: "0001" }), [done])).toBeNull();
  });
});

const roundTrip = (fileName: string, raw: string) => serializeAdr(parseAdr(fileName, raw, parseYaml).adr, stringifyYaml);

describe("an ADR with code in it", () => {
  const body = (fence: string) =>
    `---\nid: "0001"\ntitle: "T"\nstatus: accepted\ndate: 2026-01-01\n---\n\n## Context\n\nSetup:\n\n${fence}bash\n## install deps\nnpm i\n${fence}\n\nafter the fence\n\n## Decision\n\nGo.\n`;

  for (const fence of ["```", "~~~", "````"]) {
    it(`keeps a "## " line inside a ${fence} fence in its section`, () => {
      const { adr } = parseAdr("0001-t.md", body(fence), parseYaml);
      expect(adr.context).toBe(`Setup:\n\n${fence}bash\n## install deps\nnpm i\n${fence}\n\nafter the fence`);
      expect(adr.decision).toBe("Go.");
      expect(adr.extraSections).toEqual([]);
    });

    it(`writes it back as it was (${fence})`, () => {
      const once = roundTrip("0001-t.md", body(fence));
      expect(roundTrip("0001-t.md", once)).toBe(once);
      expect(parseAdr("0001-t.md", once, parseYaml).adr.context).toContain("## install deps\nnpm i");
    });
  }

  it("reads a heading again once the fence has closed, and runs an unclosed fence to the end", () => {
    const closed = parseAdr("0001-t.md", "## Context\n\n```\n## in\n```\n\n## Decision\n\nGo.\n", parseYaml).adr;
    expect([closed.context, closed.decision]).toEqual(["```\n## in\n```", "Go."]);
    const open = parseAdr("0001-t.md", "## Context\n\n```\n## in\n\n## Decision\n\nGo.\n", parseYaml).adr;
    expect(open.decision).toBe("");
    expect(open.extraSections).toEqual([]);
  });

  it("does not close a fence on a shorter or different marker", () => {
    const { adr } = parseAdr("0001-t.md", "## Context\n\n````\n```\n## in\n````\n\n## Decision\n\nGo.\n", parseYaml);
    expect(adr.context).toBe("````\n```\n## in\n````");
    expect(adr.decision).toBe("Go.");
  });

  it("keeps the indentation of a section that starts with an indented code block", () => {
    const text = "## Context\n\n    indented();\n    more();\n\n## Decision\n\nGo.\n";
    const { adr } = parseAdr("0001-t.md", text, parseYaml);
    expect(adr.context).toBe("    indented();\n    more();");
    expect(serializeAdr(adr, stringifyYaml)).toContain("## Context\n\n    indented();\n    more();\n");
  });
});

describe("an ADR's status", () => {
  const status = (value: string) => parseAdr("0001-t.md", `---\nid: "0001"\nstatus: ${value}\n---\n`, parseYaml);

  it("is read whatever its case, as adr-tools and MADR write it", () => {
    expect(status("Accepted").adr.status).toBe("accepted");
    expect(status('"  DEPRECATED "').adr.status).toBe("deprecated");
    expect(status("Accepted").problem).toBeUndefined();
    expect(roundTrip("0001-t.md", "---\nid: \"0001\"\nstatus: Accepted\n---\n")).toContain("status: accepted\n");
  });

  it("is shown as proposed, with a problem that says why, when it is not one this app knows", () => {
    const { adr, problem } = status("Rejected");
    expect(adr.status).toBe("proposed");
    expect(problem).toBe('Status "Rejected" is not one of proposed, accepted, deprecated, superseded; it is shown as proposed.');
  });
});

describe("an ADR's id", () => {
  it("comes from the number its file name starts with", () => {
    expect(adrIdFromFileName("0007-use-x.md")).toBe("0007");
    expect(adrIdFromFileName("7-use-x.md")).toBe("0007");
    expect(parseAdr("0003-x.md", "# x", parseYaml).adr.id).toBe("0003");
  });

  it("is empty, not made up from the first four characters, when the name has no number", () => {
    for (const name of ["adr-001-use-postgres.md", "adr-002-use-kafka.md", "2026-01-05-use-x.md", "20240105-use-x.md", "notes.md"]) {
      expect(adrIdFromFileName(name), name).toBe("");
      expect(parseAdr(name, "# x", parseYaml).adr.id, name).toBe("");
    }
  });

  it("does not push the next id to a year when a file is named with a date", () => {
    const adrs = ["2026-01-05-use-x.md", "20240105-y.md", "0002-z.md"].map((name) => parseAdr(name, "# x", parseYaml).adr);
    expect(nextAdrId(adrs)).toBe("0003");
  });
});
