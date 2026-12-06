import { isRecord } from "./normalize";

export const NOTES_FOLDER = "notes";
export const NOTES_INDEX = "notes/_index.md";
export const NOTES_INDEX_BODY =
  "This file is managed by Architect Companion. It lists notes linked into this project and the notes included in its report.\n";

/** Raw wikilink strings, as written in the index's properties. */
export interface NotesIndex {
  linked: string[];
  report: string[];
}

export interface NoteInfo {
  /** Vault path. */
  path: string;
  title: string;
  /** Subfolder under notes/ for project notes; the vault folder for linked notes ("" at the top). */
  folder: string;
  updatedAt: number;
  source: "project" | "linked";
  inReport: boolean;
}

export interface MissingNote {
  /** The raw index entry, e.g. "[[Old name]]". */
  entry: string;
  linkpath: string;
  inReport: boolean;
}

// The properties block may be empty (`---` straight after `---`), as the decisions' reader also accepts.
const FRONTMATTER = /^---\r?\n(?:([\s\S]*?)\r?\n)?---(?:\r?\n|$)/;

export function splitFrontmatter(text: string): { yaml: string | null; body: string } {
  const match = FRONTMATTER.exec(text);
  if (!match) return { yaml: null, body: text };
  return { yaml: match[1] ?? "", body: text.slice(match[0].length) };
}

const WIKILINK = /^\s*\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]\s*$/;

/** "[[a/b|Alias]]" → "a/b"; "[[a#h]]" → "a"; anything that is not a single wikilink → "". */
export function linkpathOf(entry: string): string {
  const match = WIKILINK.exec(entry);
  return match ? match[1].trim() : "";
}

export function wikilink(linktext: string): string {
  return `[[${linktext}]]`;
}

function linkList(value: unknown): string[] {
  if (typeof value === "string") value = [value];
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") continue;
    const path = linkpathOf(entry);
    if (!path || out.some((existing) => linkpathOf(existing) === path)) continue;
    out.push(entry.trim());
  }
  return out;
}

export function parseNotesIndex(frontmatter: unknown): NotesIndex {
  const record = isRecord(frontmatter) ? frontmatter : {};
  return { linked: linkList(record.linked), report: linkList(record.report) };
}

const ILLEGAL = /[\\/:*?"<>|#^[\]]/g;
/** Device names that Windows does not allow as a file name, with any extension. */
const RESERVED_NAME = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
const MAX_NOTE_NAME = 100;

/** A readable file name from a typed title; " 2", " 3", … on a clash. */
export function noteFileName(title: string, taken: (name: string) => boolean): string {
  // A typed ".md" is the extension, not part of the name; the file gets one extension, as Obsidian's own do.
  const base = title.replace(ILLEGAL, "").replace(/\s+/g, " ").trim().replace(/\.md$/i, "").trim().slice(0, MAX_NOTE_NAME).trim();
  if (!base) throw new Error("Note name is required");
  // `Design.excalidraw.md` is an Excalidraw drawing to Obsidian, which the Notes list leaves out, so it would never appear.
  if (/\.excalidraw$/i.test(base)) throw new Error("Note names can't end in .excalidraw: that is a drawing, not a note");
  if (base.startsWith(".")) throw new Error("Note name can't start with a dot");
  if (RESERVED_NAME.test(base)) throw new Error(`"${base}" is a reserved file name on Windows; choose another`);
  let name = `${base}.md`;
  for (let suffix = 2; taken(name); suffix += 1) name = `${base} ${suffix}.md`;
  return name;
}

export interface NoteTemplate {
  id: string;
  label: string;
  properties(date: string): Record<string, unknown>;
  headings: string[];
}

export const NOTE_TEMPLATES: NoteTemplate[] = [
  { id: "blank", label: "Blank", properties: () => ({}), headings: [] },
  { id: "meeting", label: "Meeting", properties: (date) => ({ date, attendees: [] }), headings: ["Agenda", "Notes", "Decisions", "Actions"] },
  {
    id: "interview",
    label: "Stakeholder interview",
    properties: (date) => ({ date, stakeholder: "", role: "" }),
    headings: ["Context", "Goals", "Concerns", "Quality expectations", "Follow-ups"],
  },
  {
    id: "research",
    label: "Research / spike",
    properties: (date) => ({ date, question: "" }),
    headings: ["Question", "Options considered", "Findings", "Recommendation"],
  },
  {
    id: "review",
    label: "Design review",
    properties: (date) => ({ date, reviewers: [], subject: "" }),
    headings: ["Scope", "Findings", "Risks raised", "Decisions", "Actions"],
  },
];

/** The new note's text: properties (when the template has any), the title heading, then the template's headings. */
export function noteContent(templateId: string, title: string, date: string, stringify: (value: unknown) => string): string {
  const template = NOTE_TEMPLATES.find((item) => item.id === templateId) ?? NOTE_TEMPLATES[0];
  const properties = template.properties(date);
  const head = Object.keys(properties).length ? `---\n${stringify(properties)}---\n\n` : "";
  const sections = template.headings.map((heading) => `\n## ${heading}\n`).join("");
  return `${head}# ${title.trim()}\n${sections}`;
}

export function sortNotes(notes: NoteInfo[]): NoteInfo[] {
  return [...notes].sort((a, b) => b.updatedAt - a.updatedAt || a.title.localeCompare(b.title));
}

export function filterNotes(notes: NoteInfo[], query: string): NoteInfo[] {
  const needle = query.trim().toLowerCase();
  return needle ? notes.filter((note) => note.title.toLowerCase().includes(needle)) : notes;
}
