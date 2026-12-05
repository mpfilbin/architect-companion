// tests/domain/adr.test.ts
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse, stringify } from "yaml";
import {
  adrFileName,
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
    expect(adr.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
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
  });
  it("formats today in UTC", () => {
    expect(today(new Date("2026-11-28T23:30:00Z"))).toBe("2026-11-28");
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
