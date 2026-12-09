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
const roundTrip = (fileName: string, raw: string) => serializeAdr(parseAdr(fileName, raw, parseYaml).adr, stringifyYaml);

describe("Reading an app-generated ADR", () => {
  const result = () => parseAdr("0003-use-postgresql-for-the-ledger.md", fixture, parseYaml);

  it("finds no problem", () => {
    expect(result().problem).toBeUndefined();
  });

  it("reads every field", () => {
    expect(result().adr).toMatchObject({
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

  it("writes it back byte for byte", () => {
    const { adr } = parseAdr("0003-x.md", fixture, parseYaml);
    expect(serializeAdr(adr, stringifyYaml)).toBe(fixture);
  });
});

describe("Reading an ADR written by hand or by another tool", () => {
  describe("when the tags are an Obsidian-style block list and the id is a number", () => {
    const adr = () => parseAdr("0007-t.md", "---\nid: 7\ntitle: T\ntags:\n  - one\n  - two\n---\n\n## Context\n\nC\n", parseYaml).adr;

    it("pads the id to four digits", () => {
      expect(adr().id).toBe("0007");
    });

    it("reads the tags", () => {
      expect(adr().tags).toEqual(["one", "two"]);
    });
  });

  describe("when the tags are comma-separated and the date is a Date value", () => {
    const adr = () => parseAdr("0001-x.md", "---\ntags: a, b\ndate: x\n---\n", () => ({ tags: "a, b", date: new Date("2026-04-02T00:00:00Z") })).adr;

    it("splits the tags", () => {
      expect(adr().tags).toEqual(["a", "b"]);
    });

    it("writes the date as a day", () => {
      expect(adr().date).toBe("2026-04-02");
    });
  });

  describe("when there is no frontmatter", () => {
    const adr = () => parseAdr("0012-pick-a-queue.md", "No frontmatter here.", parseYaml).adr;

    it("takes the id from the file name", () => {
      expect(adr().id).toBe("0012");
    });

    it("takes the title from the file name", () => {
      expect(adr().title).toBe("0012 Pick A Queue");
    });

    it("defaults the status to proposed", () => {
      expect(adr().status).toBe("proposed");
    });

    it("keeps the text as the preamble", () => {
      expect(adr().preamble).toBe("No frontmatter here.");
    });

    it("leaves the date empty, since a date made up on each read changes every day and keeps the decision from ever going stale", () => {
      expect(adr().date).toBe("");
    });
  });

  describe("when the YAML is invalid", () => {
    const result = () => parseAdr("0002-x.md", "---\ntitle: [unclosed\n---\n", parseYaml);

    it("reports a problem with the frontmatter", () => {
      expect(result().problem).toMatch(/frontmatter/i);
    });

    it("still returns an ADR", () => {
      expect(result().adr.id).toBe("0002");
    });
  });

  describe("when it has a preamble, unknown sections and unknown frontmatter keys", () => {
    const raw =
      "---\nid: \"0004\"\ntitle: \"T\"\nstatus: proposed\ndate: 2026-01-01\nsupersedes: \"\"\nsupersededBy: \"\"\ntags: []\nowner: alice\n---\n\nIntro text.\n\n## Context\n\nC\n\n## Risks\n\nR body\n";
    const adr = () => parseAdr("0004-t.md", raw, parseYaml).adr;
    const saved = () => serializeAdr({ ...adr(), decision: "D" }, stringifyYaml);

    it("reads the preamble", () => {
      expect(adr().preamble).toBe("Intro text.");
    });

    it("reads the unknown section", () => {
      expect(adr().extraSections).toEqual([{ heading: "Risks", body: "R body" }]);
    });

    it("reads the unknown frontmatter key", () => {
      expect(adr().extraFrontmatter).toEqual({ owner: "alice" });
    });

    it("keeps the unknown frontmatter key through a save", () => {
      expect(saved()).toContain("owner: alice\n---\n");
    });

    it("keeps the preamble through a save", () => {
      expect(saved()).toContain("\n\nIntro text.\n\n## Context\n\nC\n");
    });

    it("writes the changed section", () => {
      expect(saved()).toContain("## Decision\n\nD\n");
    });

    it("keeps the unknown section last through a save", () => {
      expect(saved().endsWith("\n## Risks\n\nR body\n")).toBe(true);
    });
  });

  describe("when the note is 1 MB of hostile text", () => {
    it("parses in linear time", () => {
      const hostile = "---\n" + "a: b\n".repeat(50_000) + "x".repeat(200_000) + "\n## \n".repeat(100_000);
      const start = performance.now();
      parseAdr("0001-x.md", hostile, () => ({}));
      // Generous because CI runs this about five times slower than a laptop; a quadratic parse takes far longer still.
      expect(performance.now() - start).toBeLessThan(2000);
    });
  });
});

describe("Giving today's date", () => {
  // Late evening on 6 December in a zone west of Greenwich is already 7 December in UTC.
  it("is the date on the user's clock, not the UTC date, in the evening", () => {
    expect(today(new Date(2026, 11, 6, 23, 30))).toBe("2026-12-06");
  });

  it("is the date on the user's clock just after midnight", () => {
    expect(today(new Date(2026, 0, 5, 0, 10))).toBe("2026-01-05");
  });
});

describe("Writing an ADR", () => {
  describe("when the user's text tries to inject YAML", () => {
    const adr = () => {
      const out = serializeAdr(sampleAdr({ title: 'x"\nstatus: accepted', date: "2026-01-01\nevil: 1" }), stringifyYaml);
      return parseAdr("0001-x.md", out, parseYaml).adr;
    };

    it("quotes it, so it reads back as the title", () => {
      expect(adr().title).toBe('x"\nstatus: accepted');
    });

    it("does not change the status", () => {
      expect(adr().status).toBe("proposed");
    });

    it("does not add a frontmatter key", () => {
      expect(adr().extraFrontmatter).toEqual({});
    });
  });
});

describe("Numbering and naming ADRs", () => {
  describe("when there are no ADRs", () => {
    it("starts at 0001", () => {
      expect(nextAdrId([])).toBe("0001");
    });
  });

  describe("when there are ADRs, one with an id that is not a number", () => {
    it("picks one past the highest numeric id", () => {
      expect(nextAdrId([{ id: "0002" }, { id: "0010" }, { id: "draft" }])).toBe("0011");
    });
  });

  describe("when building a file name", () => {
    it("is the id and the title's slug", () => {
      expect(adrFileName("0003", "Use PostgreSQL!")).toBe("0003-use-postgresql.md");
    });
  });

  describe("when deriving a title from a file name", () => {
    it("capitalizes the words after the id", () => {
      expect(titleFromFile("0003-use-postgresql.md")).toBe("0003 Use Postgresql");
    });

    it("keeps a dot inside a word", () => {
      expect(titleFromFile("0003-use-v1.5.md")).toBe("0003 Use V1.5");
    });
  });

  describe("when creating a blank draft", () => {
    it("has no file name or id, is proposed and carries the date", () => {
      expect(blankAdr("2026-11-28")).toMatchObject({ fileName: "", id: "", status: "proposed", date: "2026-11-28" });
    });
  });
});

describe("Marking a superseded decision", () => {
  const old = () => sampleAdr();

  describe("when a new decision supersedes an existing one", () => {
    it("marks the old one superseded by the new one", () => {
      const next = sampleAdr({ id: "0002", fileName: "0002-y.md", supersedes: "0001" });
      expect(applySupersede(next, [old(), next])).toMatchObject({ fileName: old().fileName, status: "superseded", supersededBy: "0002" });
    });
  });

  describe("when the decision supersedes nothing", () => {
    it("does nothing", () => {
      expect(applySupersede(sampleAdr({ id: "0002", fileName: "0002-y.md" }), [old()])).toBeNull();
    });
  });

  describe("when the decision supersedes itself", () => {
    it("does nothing", () => {
      expect(applySupersede(sampleAdr({ supersedes: "0001" }), [old()])).toBeNull();
    });
  });

  describe("when the old decision is already superseded", () => {
    it("does nothing", () => {
      const done = sampleAdr({ status: "superseded" });
      expect(applySupersede(sampleAdr({ id: "0002", fileName: "0002-y.md", supersedes: "0001" }), [done])).toBeNull();
    });
  });
});

describe("Reading an ADR with code in it", () => {
  const body = (fence: string) =>
    `---\nid: "0001"\ntitle: "T"\nstatus: accepted\ndate: 2026-01-01\n---\n\n## Context\n\nSetup:\n\n${fence}bash\n## install deps\nnpm i\n${fence}\n\nafter the fence\n\n## Decision\n\nGo.\n`;

  describe.each(["```", "~~~", "````"])("when the code is in a %s fence", (fence) => {
    const adr = () => parseAdr("0001-t.md", body(fence), parseYaml).adr;

    it("keeps a '## ' line inside the fence in its section", () => {
      expect(adr().context).toBe(`Setup:\n\n${fence}bash\n## install deps\nnpm i\n${fence}\n\nafter the fence`);
    });

    it("still reads the next section", () => {
      expect(adr().decision).toBe("Go.");
    });

    it("finds no extra section", () => {
      expect(adr().extraSections).toEqual([]);
    });

    it("writes it back as it was", () => {
      const once = roundTrip("0001-t.md", body(fence));
      expect(roundTrip("0001-t.md", once)).toBe(once);
    });

    it("keeps the code through a save", () => {
      expect(parseAdr("0001-t.md", roundTrip("0001-t.md", body(fence)), parseYaml).adr.context).toContain("## install deps\nnpm i");
    });
  });

  describe("when a fence has closed", () => {
    const adr = () => parseAdr("0001-t.md", "## Context\n\n```\n## in\n```\n\n## Decision\n\nGo.\n", parseYaml).adr;

    it("keeps the fenced heading in the context", () => {
      expect(adr().context).toBe("```\n## in\n```");
    });

    it("reads a heading again after it", () => {
      expect(adr().decision).toBe("Go.");
    });
  });

  describe("when a fence is never closed", () => {
    const adr = () => parseAdr("0001-t.md", "## Context\n\n```\n## in\n\n## Decision\n\nGo.\n", parseYaml).adr;

    it("runs it to the end, so there is no decision", () => {
      expect(adr().decision).toBe("");
    });

    it("finds no extra section", () => {
      expect(adr().extraSections).toEqual([]);
    });
  });

  describe("when a shorter or different marker appears inside a fence", () => {
    const adr = () => parseAdr("0001-t.md", "## Context\n\n````\n```\n## in\n````\n\n## Decision\n\nGo.\n", parseYaml).adr;

    it("does not close the fence on it", () => {
      expect(adr().context).toBe("````\n```\n## in\n````");
    });

    it("reads the next section after the real close", () => {
      expect(adr().decision).toBe("Go.");
    });
  });

  describe("when a section starts with an indented code block", () => {
    const text = "## Context\n\n    indented();\n    more();\n\n## Decision\n\nGo.\n";

    it("keeps the indentation", () => {
      expect(parseAdr("0001-t.md", text, parseYaml).adr.context).toBe("    indented();\n    more();");
    });

    it("keeps it through a save", () => {
      expect(roundTrip("0001-t.md", text)).toContain("## Context\n\n    indented();\n    more();\n");
    });
  });
});

describe("Reading an ADR's status", () => {
  const status = (value: string) => parseAdr("0001-t.md", `---\nid: "0001"\nstatus: ${value}\n---\n`, parseYaml);

  describe("when it is written in another case, as adr-tools and MADR write it", () => {
    it("reads Accepted as accepted", () => {
      expect(status("Accepted").adr.status).toBe("accepted");
    });

    it("trims and lowercases DEPRECATED", () => {
      expect(status('"  DEPRECATED "').adr.status).toBe("deprecated");
    });

    it("reports no problem", () => {
      expect(status("Accepted").problem).toBeUndefined();
    });

    it("writes it back in lowercase", () => {
      expect(roundTrip("0001-t.md", "---\nid: \"0001\"\nstatus: Accepted\n---\n")).toContain("status: accepted\n");
    });
  });

  describe("when it is not one this app knows", () => {
    it("shows it as proposed", () => {
      expect(status("Rejected").adr.status).toBe("proposed");
    });

    it("reports a problem that says why", () => {
      expect(status("Rejected").problem).toBe('Status "Rejected" is not one of proposed, accepted, deprecated, superseded; it is shown as proposed.');
    });
  });
});

describe("Reading an ADR's id from its file name", () => {
  describe("when the name starts with a number", () => {
    it("pads it to four digits", () => {
      expect(adrIdFromFileName("7-use-x.md")).toBe("0007");
    });

    it("keeps a four-digit number", () => {
      expect(adrIdFromFileName("0007-use-x.md")).toBe("0007");
    });

    it("uses it as the ADR's id", () => {
      expect(parseAdr("0003-x.md", "# x", parseYaml).adr.id).toBe("0003");
    });
  });

  describe("when the name has no number to start with", () => {
    const names = ["adr-001-use-postgres.md", "adr-002-use-kafka.md", "2026-01-05-use-x.md", "20240105-use-x.md", "notes.md"];

    it.each(names)("is empty for %s, not made up from the first four characters", (name) => {
      expect(adrIdFromFileName(name)).toBe("");
    });

    it.each(names)("gives the ADR for %s no id", (name) => {
      expect(parseAdr(name, "# x", parseYaml).adr.id).toBe("");
    });
  });

  describe("when some files are named with a date", () => {
    it("does not push the next id to a year", () => {
      const adrs = ["2026-01-05-use-x.md", "20240105-y.md", "0002-z.md"].map((name) => parseAdr(name, "# x", parseYaml).adr);
      expect(nextAdrId(adrs)).toBe("0003");
    });
  });
});
