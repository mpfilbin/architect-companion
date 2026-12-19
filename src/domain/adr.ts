import { slugify } from "../kernel/slug";
import type { Adr, AdrStatus } from "./types";

export type ParseYaml = (text: string) => unknown;
export type StringifyYaml = (value: unknown) => string;

export const ADR_STATUSES: AdrStatus[] = ["proposed", "accepted", "deprecated", "superseded"];

export type AdrSectionKey = "context" | "decision" | "consequences" | "alternatives" | "compliance" | "notes";

export const ADR_SECTIONS: { key: AdrSectionKey; heading: string; hint: string }[] = [
  { key: "context", heading: "Context", hint: "Forces at work. What makes this decision necessary?" },
  { key: "decision", heading: "Decision", hint: "The choice, in a sentence a new engineer can repeat." },
  { key: "consequences", heading: "Consequences", hint: "What becomes easier, harder, or newly risky." },
  { key: "alternatives", heading: "Alternatives", hint: "Options considered, and why they lost." },
  { key: "compliance", heading: "Compliance", hint: "Requirements, constraints, or characteristics this satisfies." },
  { key: "notes", heading: "Notes", hint: "Follow-ups, links, and open questions." },
];

const KNOWN_KEYS = new Set(["id", "title", "status", "date", "supersedes", "supersededBy", "tags"]);
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** The date on the user's clock (not the UTC date, which is already tomorrow in the evening west of Greenwich), as YYYY-MM-DD. */
export function today(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/**
 * The number a decision file's name starts with ("0007-use-x.md", "7-use-x.md"), padded to four digits; "" when
 * it has none ("adr-001-x.md", or a date such as "2026-01-05-x.md" or "20240105-x.md"), which the app then numbers
 * itself on the next save. A date is not an id: reading it as one would make the next decision 2027.
 */
export function adrIdFromFileName(fileName: string): string {
  const match = /^(\d{1,4})-/.exec(fileName);
  if (!match) return "";
  // "2026-01-05-x": a four-digit year followed by a month and a day is a date.
  if (/^\d{4}-\d{2}-\d{2}/.test(fileName)) return "";
  return match[1].padStart(4, "0");
}

export function titleFromFile(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "");
  return base
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function blankAdr(date: string): Adr {
  return {
    fileName: "", id: "", title: "", status: "proposed", date, supersedes: "", supersededBy: "", tags: [],
    context: "", decision: "", consequences: "", alternatives: "", compliance: "", notes: "",
    preamble: "", extraSections: [], extraFrontmatter: {},
  };
}

/** Splits text into lines without regex backtracking; keeps "\r" off line ends. */
function lines(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  while (start <= text.length) {
    const end = text.indexOf("\n", start);
    const stop = end === -1 ? text.length : end;
    let line = text.slice(start, stop);
    if (line.endsWith("\r")) line = line.slice(0, -1);
    out.push(line);
    if (end === -1) break;
    start = end + 1;
  }
  return out;
}

function splitFrontmatter(raw: string): { yaml: string | null; body: string } {
  if (!raw.startsWith("---\n") && !raw.startsWith("---\r\n")) return { yaml: null, body: raw };
  const all = lines(raw);
  for (let i = 1; i < all.length; i++) {
    if (all[i] === "---") {
      return { yaml: all.slice(1, i).join("\n"), body: all.slice(i + 1).join("\n") };
    }
  }
  return { yaml: null, body: raw };
}

function scalar(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  return "";
}

function tagList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(scalar).map((tag) => tag.trim()).filter(Boolean);
  if (typeof value === "string") return value.split(",").map((tag) => tag.trim()).filter(Boolean);
  return [];
}

/** A code fence opens or closes on three or more backticks or tildes, indented by at most three spaces. */
const FENCE = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/;

/** Only blank lines at the start and whitespace at the end go: a leading indent is code, and is kept. */
function trimSection(text: string): string {
  let start = 0;
  for (;;) {
    const end = text.indexOf("\n", start);
    if (end === -1 || text.slice(start, end).trim() !== "") break;
    start = end + 1;
  }
  return text.slice(start).trimEnd();
}

function splitSections(body: string): { preamble: string; sections: { heading: string; body: string }[] } {
  const sections: { heading: string; body: string }[] = [];
  const preamble: string[] = [];
  let current: { heading: string; lines: string[] } | null = null;
  const flush = () => {
    if (current) sections.push({ heading: current.heading, body: trimSection(current.lines.join("\n")) });
  };
  // The marker of the fence that is open; a "## " line inside it is code, not a heading.
  let fence: string | null = null;
  for (const line of lines(body)) {
    const marker = FENCE.exec(line)?.[1] ?? null;
    if (fence !== null) {
      if (marker !== null && marker[0] === fence[0] && marker.length >= fence.length && line.trim() === marker) fence = null;
    } else if (marker !== null) {
      fence = marker;
    }
    if (fence === null && marker === null && line.startsWith("## ")) {
      flush();
      current = { heading: line.slice(3).trim(), lines: [] };
    } else if (current) {
      current.lines.push(line);
    } else {
      preamble.push(line);
    }
  }
  flush();
  return { preamble: trimSection(preamble.join("\n")), sections };
}

export function parseAdr(fileName: string, raw: string, parseYaml: ParseYaml): { adr: Adr; problem?: string } {
  const { yaml, body } = splitFrontmatter(raw);
  let data: Record<string, unknown> = {};
  let problem: string | undefined;
  if (yaml !== null) {
    try {
      const parsed = parseYaml(yaml);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) data = parsed as Record<string, unknown>;
    } catch (error) {
      problem = `Frontmatter could not be read: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  const { preamble, sections } = splitSections(body);
  const known = new Map<string, string>();
  const extraSections: { heading: string; body: string }[] = [];
  for (const section of sections) {
    const isKnown = ADR_SECTIONS.some((s) => s.heading === section.heading);
    if (isKnown && !known.has(section.heading)) known.set(section.heading, section.body);
    else extraSections.push(section);
  }

  const extraFrontmatter: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(data)) {
    if (!KNOWN_KEYS.has(key)) extraFrontmatter[key] = value;
  }

  const rawId = data.id;
  const id = typeof rawId === "number" ? String(rawId).padStart(4, "0") : scalar(rawId) || adrIdFromFileName(fileName);
  // adr-tools and MADR write "Accepted"; the match is not case-sensitive.
  const rawStatus = scalar(data.status).trim();
  const status = rawStatus.toLowerCase() as AdrStatus;
  if (rawStatus && !ADR_STATUSES.includes(status) && !problem) {
    problem = `Status "${rawStatus}" is not one of ${ADR_STATUSES.join(", ")}; it is shown as proposed.`;
  }
  const adr: Adr = {
    fileName,
    id,
    title: scalar(data.title) || titleFromFile(fileName),
    status: ADR_STATUSES.includes(status) ? status : "proposed",
    // A decision with no date stays without one (saving fills it in), so it does not get a new date on every read.
    date: scalar(data.date),
    supersedes: scalar(data.supersedes),
    supersededBy: scalar(data.supersededBy),
    tags: tagList(data.tags),
    context: known.get("Context") ?? "",
    decision: known.get("Decision") ?? "",
    consequences: known.get("Consequences") ?? "",
    alternatives: known.get("Alternatives") ?? "",
    compliance: known.get("Compliance") ?? "",
    notes: known.get("Notes") ?? "",
    preamble,
    extraSections,
    extraFrontmatter,
  };
  return problem ? { adr, problem } : { adr };
}

const quote = (value: string) => JSON.stringify(value);

export function serializeAdr(adr: Adr, stringifyYaml: StringifyYaml): string {
  const status = ADR_STATUSES.includes(adr.status) ? adr.status : "proposed";
  const date = DATE_ONLY.test(adr.date) ? adr.date : quote(adr.date);
  const tags = adr.tags.map(quote).join(", ");
  let frontmatter =
    `id: ${quote(adr.id)}\ntitle: ${quote(adr.title)}\nstatus: ${status}\ndate: ${date}\n` +
    `supersedes: ${quote(adr.supersedes)}\nsupersededBy: ${quote(adr.supersededBy)}\ntags: [${tags}]\n`;
  if (Object.keys(adr.extraFrontmatter).length > 0) {
    frontmatter += `${stringifyYaml(adr.extraFrontmatter).trimEnd()}\n`;
  }
  const known = ADR_SECTIONS.map(({ key, heading }) => `## ${heading}\n\n${trimSection(adr[key])}\n`).join("\n");
  const extras = adr.extraSections.map((section) => `\n## ${section.heading}\n\n${trimSection(section.body)}\n`).join("");
  const preamble = adr.preamble.trim() ? `${trimSection(adr.preamble)}\n\n` : "";
  return `---\n${frontmatter}---\n\n${preamble}${known}${extras}`;
}

export function nextAdrId(adrs: Pick<Adr, "id">[]): string {
  const max = adrs.reduce((highest, adr) => Math.max(highest, Number.parseInt(adr.id, 10) || 0), 0);
  return String(max + 1).padStart(4, "0");
}

export function adrFileName(id: string, title: string): string {
  return `${id}-${slugify(title)}.md`;
}

/** The decision to rewrite as superseded after saving `saved`, if any (the app's rule). */
export function applySupersede(saved: Adr, all: Adr[]): Adr | null {
  if (!saved.supersedes) return null;
  const target = all.find((item) => item.id === saved.supersedes && item.fileName !== saved.fileName);
  if (!target || target.status === "superseded") return null;
  return { ...target, status: "superseded", supersededBy: saved.id };
}

/**
 * The decision to rewrite as no longer superseded, when `before` (a decision as it was saved) superseded one and `after`
 * (what it is now, or null when it was deleted) no longer does. Only a decision that `before` itself superseded is put
 * back, as accepted: the status it most likely had when it was superseded.
 */
export function releaseSupersede(before: Adr | undefined, after: Adr | null, all: Adr[]): Adr | null {
  if (!before || !before.supersedes || (after && after.supersedes === before.supersedes)) return null;
  const target = all.find((item) => item.id === before.supersedes && item.fileName !== before.fileName);
  if (!target || target.status !== "superseded" || target.supersededBy !== before.id) return null;
  return { ...target, status: "accepted", supersededBy: "" };
}

export function adrStatusColor(status: AdrStatus): "yellow" | "green" | "orange" | "secondary" {
  if (status === "accepted") return "green";
  if (status === "proposed") return "yellow";
  if (status === "deprecated") return "orange";
  return "secondary";
}
