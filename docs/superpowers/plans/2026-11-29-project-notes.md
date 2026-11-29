# Project Notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an Architect Companion project hold Markdown notes, link existing vault notes, and include chosen notes in the architecture report, with their diagrams, sketches and images rendered in the PDF.

**Architecture:** Pure domain code (`src/domain/notes.ts`, `src/domain/note-markdown.ts`) holds the index format, naming, templates and the Markdown-to-report-block converter. `ProjectStore` does all file I/O, including the `notes/_index.md` wikilink index written through `processFrontMatter`. A Svelte **Notes** module lists and previews notes; report export gathers notes, converts them, renders their pictures through injected renderers, and trims to the PDF size budget in stages.

**Tech Stack:** TypeScript, Svelte 5 (runes), Obsidian API, Vitest with jsdom and the repo's Obsidian stand-in (`tests/support/obsidian.ts`, `tests/support/vault.ts`), React/tldraw only under `src/ui/sketches/react/`.

**Spec:** `docs/superpowers/specs/2026-11-29-project-notes-design.md` (read it first; this plan argues from it).

## Global Constraints

- Branch `feat/project-notes`. Commit after every task. Every commit message ends with a blank line and `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Before each commit: `npm run typecheck` and `npm test` must pass.
- `src/domain/` never imports `obsidian`, `svelte` or the DOM; YAML functions are passed in (AGENTS.md).
- `react`, `react-dom`, `tldraw`, `@tldraw/*` are imported only under `src/ui/sketches/react/`.
- Never assign note content to `innerHTML` / `{@html}`; previews use `MarkdownRenderer.render`. Report output goes through `escapeHtml` (C-14).
- The plugin writes only inside the project folder. Notes outside it are read-only.
- No network requests except through the existing `KrokiClient` when Kroki is enabled.
- Index file: `<project>/notes/_index.md`, properties `linked` and `report`, body `This file is managed by Architect Companion. It lists notes linked into this project and the notes included in its report.`
- Image cap: 512 KB (`512 * 1024` bytes). PDF cap: existing `PDF_MAX_URL_CHARS` (2,000,000). Hidden tldraw export timeout: 10,000 ms.
- Version bump to 0.18.0 happens only in the final task, as its own commit.
- UI copy follows the spec exactly (labels "Notes", "New note", "Link existing note", "Include in report", "Open", "Open to the right", "Reveal in file explorer", "Unlink", "Delete", "Missing", "In report", "This note can no longer be found", "Remove").

## File Structure

| File | Responsibility |
|---|---|
| `src/domain/notes.ts` (new) | Index format and edits, wikilink parsing, note file names, templates, note sorting and search |
| `src/storage/paths.ts` | `notes` in `PROJECT_FOLDERS` |
| `src/storage/ProjectStore.ts` | Note listing, reading, create, delete, link, unlink, report toggle, report entries, note count |
| `src/domain/types.ts`, `src/domain/summary.ts` | `noteCount` in the snapshot, `counts.notes` in the summary |
| `tests/support/vault.ts` | Fake `metadataCache` (link resolution) and `fileManager.processFrontMatter` |
| `src/ui/notes/NotesModule.svelte` (new) | Module shell: loads notes, routes, opens dialogs |
| `src/ui/notes/NotesList.svelte` (new) | Toolbar, search, two groups, badges |
| `src/ui/notes/NotePreview.svelte` (new) | Actions, report toggle, rendered note, live re-render |
| `src/ui/notes/NewNoteModal.ts` (new) | Name and Template dialog |
| `src/ui/notes/LinkNoteModal.ts` (new) | Fuzzy picker over vault notes |
| `src/ui/modules.ts`, `src/ui/host.ts`, `src/ui/ProjectShell.svelte` | Notes module registration and routing |
| `src/ui/overview/tiles.ts` | Notes tile |
| `src/main.ts` | `new-note` and `link-note` commands |
| `src/ui/field-help.ts` | `note.name`, `note.template` |
| `src/domain/note-markdown.ts` (new) | Note Markdown → `NoteBlock[]` (pure) |
| `src/domain/report.ts` | `h4`, ordered lists, `picture` and `note-embed` blocks, Notes section, exported block type |
| `src/services/note-report.ts` (new) | `NoteBlock[]` → report blocks: plain (stage 2) and with rendered pictures (stage 3) |
| `src/services/report-export.ts` | Gather notes; size budget stages |
| `src/ui/sketches/react/mountSketch.tsx` | `whenReady()` on the island |
| `src/ui/sketches/react/render-sketch-svg.ts` (new) | Hidden, serialized tldraw SVG export |
| `src/ui/report/export-report.ts` | Pass renderers (tldraw, Excalidraw) into the PDF export |
| `src/domain/encoding.ts` | `base64Bytes` |
| `styles.css` | Notes module and off-screen sketch styles |
| `README.md`, `docs/security/threat-model.md`, `docs/testing/notes-manual-checks.md` (new) | Docs |

---

## Stage 1 — Notes module

### Task 1: Notes domain

**Files:**
- Create: `src/domain/notes.ts`
- Test: `tests/domain/notes.test.ts`

**Interfaces:**
- Produces (used by Tasks 2–4, 6):
  - `NOTES_FOLDER = "notes"`, `NOTES_INDEX = "notes/_index.md"`, `NOTES_INDEX_BODY: string`
  - `interface NotesIndex { linked: string[]; report: string[] }` (raw wikilink strings like `"[[a/b]]"`)
  - `splitFrontmatter(text: string): { yaml: string | null; body: string }`
  - `parseNotesIndex(frontmatter: unknown): NotesIndex`
  - `linkpathOf(entry: string): string`
  - `wikilink(linktext: string): string`
  - `noteFileName(title: string, taken: (name: string) => boolean): string`
  - `interface NoteTemplate { id: string; label: string; properties(date: string): Record<string, unknown>; headings: string[] }`
  - `NOTE_TEMPLATES: NoteTemplate[]`
  - `noteContent(templateId: string, title: string, date: string, stringify: (value: unknown) => string): string`
  - `interface NoteInfo { path: string; title: string; folder: string; updatedAt: number; source: "project" | "linked"; inReport: boolean }`
  - `interface MissingNote { entry: string; linkpath: string; inReport: boolean }`
  - `sortNotes(notes: NoteInfo[]): NoteInfo[]`, `filterNotes(notes: NoteInfo[], query: string): NoteInfo[]`

- [ ] **Step 1: Write the failing test**

```ts
// tests/domain/notes.test.ts
import { describe, expect, it } from "vitest";
import { stringify } from "yaml";
import {
  NOTE_TEMPLATES, filterNotes, linkpathOf, noteContent, noteFileName, parseNotesIndex, sortNotes, splitFrontmatter, wikilink,
  type NoteInfo,
} from "../../src/domain/notes";

const note = (path: string, updatedAt: number, source: NoteInfo["source"] = "project"): NoteInfo => ({
  path, title: path.split("/").pop()!.replace(/\.md$/, ""), folder: "", updatedAt, source, inReport: false,
});

describe("notes index", () => {
  it("splits frontmatter from the body", () => {
    expect(splitFrontmatter("---\na: 1\n---\nBody\n")).toEqual({ yaml: "a: 1", body: "Body\n" });
    expect(splitFrontmatter("No frontmatter")).toEqual({ yaml: null, body: "No frontmatter" });
    expect(splitFrontmatter("---\r\na: 1\r\n---\r\n")).toEqual({ yaml: "a: 1", body: "" });
  });

  it("parses linked and report lists, ignoring junk and duplicates", () => {
    expect(parseNotesIndex({ linked: ["[[A]]", "[[A|alias]]", 3, "plain", "[[B#Heading]]"], report: "[[C]]" })).toEqual({
      linked: ["[[A]]", "[[B#Heading]]"],
      report: [],
    });
    expect(parseNotesIndex(null)).toEqual({ linked: [], report: [] });
  });

  it("extracts link paths and builds wikilinks", () => {
    expect(linkpathOf("[[Team/Sync|Weekly]]")).toBe("Team/Sync");
    expect(linkpathOf(" [[Spike#Findings]] ")).toBe("Spike");
    expect(linkpathOf("Spike")).toBe("");
    expect(wikilink("Team/Sync")).toBe("[[Team/Sync]]");
  });
});

describe("note file names", () => {
  it("keeps readable titles, strips illegal characters, and suffixes clashes", () => {
    expect(noteFileName("  Platform sync: Q4  ", () => false)).toBe("Platform sync Q4.md");
    expect(noteFileName('a/b\\c*d?e"f<g>h|i#j^k[l]m', () => false)).toBe("abcdefghijklm.md");
    const taken = new Set(["Sync.md", "Sync 2.md"]);
    expect(noteFileName("Sync", (name) => taken.has(name))).toBe("Sync 3.md");
  });

  it("rejects empty names and names starting with a dot", () => {
    expect(() => noteFileName("  ", () => false)).toThrow("Note name is required");
    expect(() => noteFileName("/:*", () => false)).toThrow("Note name is required");
    expect(() => noteFileName(".hidden", () => false)).toThrow("Note name can't start with a dot");
  });
});

describe("templates", () => {
  it("offers the five templates in order", () => {
    expect(NOTE_TEMPLATES.map((t) => t.label)).toEqual(["Blank", "Meeting", "Stakeholder interview", "Research / spike", "Design review"]);
  });

  it("writes a title heading, the template's properties and headings", () => {
    expect(noteContent("blank", "Ideas", "2026-11-29", stringify)).toBe("# Ideas\n");
    const meeting = noteContent("meeting", "Platform sync", "2026-11-29", stringify);
    expect(meeting).toBe("---\ndate: 2026-11-29\nattendees: []\n---\n\n# Platform sync\n\n## Agenda\n\n## Notes\n\n## Decisions\n\n## Actions\n");
    expect(noteContent("interview", "Finance", "2026-11-29", stringify)).toContain("stakeholder: \"\"\nrole: \"\"\n");
    expect(noteContent("research", "Spike", "2026-11-29", stringify)).toContain("## Options considered");
    expect(noteContent("review", "Review", "2026-11-29", stringify)).toContain("reviewers: []\nsubject: \"\"\n");
  });

  it("falls back to Blank for an unknown template", () => {
    expect(noteContent("nope", "X", "2026-11-29", stringify)).toBe("# X\n");
  });
});

describe("sorting and search", () => {
  it("sorts newest first, then by title", () => {
    expect(sortNotes([note("notes/b.md", 1), note("notes/a.md", 1), note("notes/c.md", 5)]).map((n) => n.title)).toEqual(["c", "a", "b"]);
  });

  it("filters by title, case-insensitively", () => {
    const notes = [note("notes/Platform sync.md", 1), note("notes/Spike.md", 2)];
    expect(filterNotes(notes, "SYNC").map((n) => n.title)).toEqual(["Platform sync"]);
    expect(filterNotes(notes, "  ")).toEqual(notes);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run tests/domain/notes.test.ts`
Expected: FAIL — cannot resolve `../../src/domain/notes`.

- [ ] **Step 3: Write the implementation**

```ts
// src/domain/notes.ts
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

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;

export function splitFrontmatter(text: string): { yaml: string | null; body: string } {
  const match = FRONTMATTER.exec(text);
  if (!match) return { yaml: null, body: text };
  return { yaml: match[1], body: text.slice(match[0].length) };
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

/** A readable file name from a typed title; " 2", " 3", … on a clash. */
export function noteFileName(title: string, taken: (name: string) => boolean): string {
  const base = title.replace(ILLEGAL, "").replace(/\s+/g, " ").trim();
  if (!base) throw new Error("Note name is required");
  if (base.startsWith(".")) throw new Error("Note name can't start with a dot");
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
```

Note: the `yaml` package's `stringify` writes `date: 2026-11-29` unquoted and `stakeholder: ""` quoted, as the test expects. If `isRecord` is not exported from `src/domain/normalize.ts`, check with `grep -n "export function isRecord" src/domain/normalize.ts` (it is imported by `ProjectStore.ts`, so it is).

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run tests/domain/notes.test.ts`
Expected: PASS. If the meeting-content assertion differs only by YAML formatting, print `noteContent(...)` and align the expectation with what `yaml.stringify` produces (do not hand-build YAML).

- [ ] **Step 5: Commit**

```bash
npm run typecheck && npm test
git add src/domain/notes.ts tests/domain/notes.test.ts
git commit -m "feat: notes domain: index, names, templates

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 2: Notes storage in ProjectStore

**Files:**
- Modify: `src/storage/paths.ts` (`PROJECT_FOLDERS`), `src/storage/ProjectStore.ts`, `src/domain/types.ts` (`ProjectSnapshot.noteCount`, `ProjectSummary.counts.notes`), `src/domain/summary.ts`, `tests/support/vault.ts`, `tests/support/fixtures.ts` and any test that builds a `ProjectSnapshot` or summary literal (find them with `grep -rn "sketchCount\|sketches:" tests src`)
- Test: `tests/storage/ProjectStore.notes.test.ts`

**Interfaces:**
- Consumes: Task 1 exports.
- Produces (used by Tasks 3, 4, 6):
  - `ProjectStore.listNotes(): Promise<{ notes: NoteInfo[]; missing: MissingNote[] }>` (notes sorted with `sortNotes`; project notes first group, linked second, distinguished by `source`)
  - `ProjectStore.noteFile(path: string): TFile | null` — the file only if it is a project note or a resolved linked note
  - `ProjectStore.readNote(path: string): Promise<string>` — throws `"That note no longer exists"` otherwise
  - `ProjectStore.createNote(title: string, templateId: string): Promise<NoteInfo>`
  - `ProjectStore.deleteNote(path: string): Promise<void>` (project notes only)
  - `ProjectStore.linkNote(path: string): Promise<void>` (outside the project only)
  - `ProjectStore.unlinkNote(key: string): Promise<void>` — `key` is a resolved vault path or a raw missing entry
  - `ProjectStore.setInReport(key: string, include: boolean): Promise<void>`
  - `ProjectStore.linkCandidates(): TFile[]` — vault `.md` files outside the project, not already linked
  - `ProjectStore.reportNotes(fromRelative: string): Promise<{ title: string; missing: boolean; linktext: string; path: string | null; markdown: string }[]>`
  - `ProjectSnapshot.noteCount: number`, `ProjectSummary.counts.notes: number`

- [ ] **Step 1: Add the fakes to the vault test support**

In `tests/support/vault.ts`, inside `makeApp()` after `app.vault = vault;`, replace the `app.fileManager = …` line with:

```ts
  app.fileManager = {
    trashFile: async (file: TAbstractFile) => vault.delete(file),
    /** Like Obsidian's: parse the frontmatter, let fn mutate it, write it back above the unchanged body. */
    processFrontMatter: async (file: TFile, fn: (frontmatter: Record<string, unknown>) => void) => {
      await vault.process(file, (text) => {
        const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text);
        const data = (match ? (parseYaml(match[1]) as Record<string, unknown> | null) : null) ?? {};
        fn(data);
        const body = match ? text.slice(match[0].length) : text;
        return `---\n${stringifyYaml(data)}---\n${body}`;
      });
    },
  };
  /** Link resolution like Obsidian's for the cases the plugin uses: exact path (with or without .md), then unique basename. */
  app.metadataCache = {
    getFirstLinkpathDest(linkpath: string, _sourcePath: string): TFile | null {
      const exact = vault.getFileByPath(linkpath) ?? vault.getFileByPath(`${linkpath}.md`);
      if (exact) return exact;
      const name = linkpath.split("/").pop() ?? linkpath;
      return vault.getFiles().find((file) => file.basename === name || file.name === name) ?? null;
    },
    fileToLinktext(file: TFile, _sourcePath: string, omitMdExtension = true): string {
      const strip = omitMdExtension && file.extension === "md";
      const unique = vault.getFiles().filter((other) => other.basename === file.basename).length === 1;
      if (unique) return strip ? file.basename : file.name;
      return strip ? file.path.slice(0, -3) : file.path;
    },
  };
```

and extend the first import line to `import { App, TAbstractFile, TFile, TFolder, normalizePath, parseYaml, stringifyYaml } from "obsidian";`.

- [ ] **Step 2: Write the failing test**

```ts
// tests/storage/ProjectStore.notes.test.ts
import { beforeEach, describe, expect, it } from "vitest";
import { resetObsidianStandIn } from "obsidian";
import { NOTES_INDEX } from "../../src/domain/notes";
import { ProjectStore } from "../../src/storage/ProjectStore";
import { makeApp, seedProject } from "../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup() {
  const env = makeApp();
  await seedProject(env.vault, "P");
  const store = await ProjectStore.open(env.app, "P");
  return { ...env, store };
}

describe("ProjectStore notes", () => {
  it("lists project notes at any depth, without the index or dot files", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/Kickoff.md", "# Kickoff\n");
    await vault.seed("P/notes/meetings/Sync.md", "# Sync\n");
    await vault.seed("P/notes/.hidden.md", "x");
    await vault.seed(`P/${NOTES_INDEX}`, "---\nlinked: []\nreport: []\n---\n");
    await vault.seed("P/notes/diagram.png", "x");
    const { notes, missing } = await store.listNotes();
    expect(notes.map((n) => [n.title, n.folder, n.source])).toEqual([
      ["Sync", "meetings", "project"],
      ["Kickoff", "", "project"],
    ]);
    expect(missing).toEqual([]);
  });

  it("creates a note from a template, with a readable name and clash suffix", async () => {
    const { vault, store } = await setup();
    const first = await store.createNote("Platform sync", "meeting");
    expect(first.path).toBe("P/notes/Platform sync.md");
    expect(vault.text("P/notes/Platform sync.md")).toContain("## Agenda");
    const second = await store.createNote("Platform sync", "blank");
    expect(second.path).toBe("P/notes/Platform sync 2.md");
    expect(vault.text("P/notes/Platform sync 2.md")).toBe("# Platform sync\n");
  });

  it("links an outside note into the index, resolves it, and refuses project or missing files", async () => {
    const { vault, store } = await setup();
    await vault.seed("Team/Weekly.md", "# Weekly\n");
    await store.linkNote("Team/Weekly.md");
    expect(vault.text(`P/${NOTES_INDEX}`)).toContain("linked:\n  - \"[[Weekly]]\"");
    expect(vault.text(`P/${NOTES_INDEX}`)).toContain("This file is managed by Architect Companion.");
    const { notes } = await store.listNotes();
    expect(notes.find((n) => n.source === "linked")).toMatchObject({ path: "Team/Weekly.md", title: "Weekly", folder: "Team" });
    await expect(store.linkNote("P/notes/x.md")).rejects.toThrow("Choose a note outside this project");
    await expect(store.linkNote("Nope.md")).rejects.toThrow("That note no longer exists");
    await store.linkNote("Team/Weekly.md");
    expect((vault.text(`P/${NOTES_INDEX}`)!.match(/Weekly/g) ?? []).length).toBe(1);
  });

  it("reports missing linked notes and removes them by entry", async () => {
    const { vault, store } = await setup();
    await vault.seed(`P/${NOTES_INDEX}`, "---\nlinked:\n  - \"[[Gone]]\"\nreport:\n  - \"[[Gone]]\"\n---\nBody\n");
    const { missing } = await store.listNotes();
    expect(missing).toEqual([{ entry: "[[Gone]]", linkpath: "Gone", inReport: true }]);
    await store.unlinkNote("[[Gone]]");
    expect((await store.listNotes()).missing).toEqual([]);
    expect(vault.text(`P/${NOTES_INDEX}`)).not.toContain("Gone");
    expect(vault.text(`P/${NOTES_INDEX}`)).toContain("Body\n");
  });

  it("toggles notes in the report, keeping order, and unlink also removes from the report", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "a");
    await vault.seed("Team/B.md", "b");
    await store.linkNote("Team/B.md");
    await store.setInReport("P/notes/A.md", true);
    await store.setInReport("Team/B.md", true);
    let { notes } = await store.listNotes();
    expect(notes.filter((n) => n.inReport).map((n) => n.title).sort()).toEqual(["A", "B"]);
    expect((await store.reportNotes("Architecture report.md")).map((n) => n.title)).toEqual(["A", "B"]);
    await store.setInReport("P/notes/A.md", false);
    await store.unlinkNote("Team/B.md");
    ({ notes } = await store.listNotes());
    expect(notes.some((n) => n.inReport)).toBe(false);
    expect(notes.map((n) => n.title)).toEqual(["A"]);
  });

  it("deletes only project notes, and drops them from the report", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "a");
    await vault.seed("Team/B.md", "b");
    await store.setInReport("P/notes/A.md", true);
    await store.deleteNote("P/notes/A.md");
    expect(vault.getFileByPath("P/notes/A.md")).toBeNull();
    expect(vault.text(`P/${NOTES_INDEX}`)).not.toContain("[[A]]");
    await expect(store.deleteNote("Team/B.md")).rejects.toThrow("That note no longer exists");
    await expect(store.deleteNote(`P/${NOTES_INDEX}`)).rejects.toThrow("That note no longer exists");
  });

  it("reads only project and linked notes", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "alpha");
    await vault.seed("Elsewhere/C.md", "secret");
    expect(await store.readNote("P/notes/A.md")).toBe("alpha");
    await expect(store.readNote("Elsewhere/C.md")).rejects.toThrow("That note no longer exists");
    expect(store.noteFile("Elsewhere/C.md")).toBeNull();
  });

  it("offers link candidates outside the project, not already linked", async () => {
    const { vault, store } = await setup();
    await vault.seed("Team/B.md", "b");
    await vault.seed("Team/C.md", "c");
    await vault.seed("P/notes/A.md", "a");
    await vault.seed("Team/pic.png", "x");
    await store.linkNote("Team/B.md");
    expect(store.linkCandidates().map((f) => f.path)).toEqual(["Team/C.md"]);
  });

  it("returns report entries with link text relative to the report, and missing entries", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "alpha");
    await vault.seed(`P/${NOTES_INDEX}`, "---\nlinked: []\nreport:\n  - \"[[A]]\"\n  - \"[[Gone]]\"\n---\n");
    expect(await store.reportNotes("Architecture report.md")).toEqual([
      { title: "A", missing: false, linktext: "A", path: "P/notes/A.md", markdown: "alpha" },
      { title: "Gone", missing: true, linktext: "Gone", path: null, markdown: "" },
    ]);
  });

  it("treats an unparseable index as empty, reports a problem, and refuses to write it", async () => {
    const { vault, store } = await setup();
    await vault.seed(`P/${NOTES_INDEX}`, "---\nlinked: [unclosed\n---\n");
    await vault.seed("Team/B.md", "b");
    expect((await store.listNotes()).notes).toEqual([]);
    expect(store.problems().map((p) => p.file)).toContain(NOTES_INDEX);
    await expect(store.linkNote("Team/B.md")).rejects.toThrow(`${NOTES_INDEX} could not be read; fix or remove it before saving`);
  });

  it("counts project and resolved linked notes in the snapshot", async () => {
    const { vault, store } = await setup();
    await vault.seed("P/notes/A.md", "a");
    await vault.seed("Team/B.md", "b");
    await store.linkNote("Team/B.md");
    expect((await store.loadAll()).noteCount).toBe(2);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npx vitest run tests/storage/ProjectStore.notes.test.ts`
Expected: FAIL — `store.listNotes is not a function`.

- [ ] **Step 4: Implement**

`src/storage/paths.ts`: add `"notes",` to `PROJECT_FOLDERS` after `"sketches",`.

`src/domain/types.ts`: add `noteCount: number;` to `ProjectSnapshot` after `sketchCount`, and `notes: number;` to `ProjectSummary.counts` after `sketches`. `src/domain/summary.ts`: add `notes: snapshot.noteCount,` after `sketches:`. Then add `noteCount: 0` / `notes: 0` wherever tests or fixtures build these literals (`grep -rn "sketchCount\|sketches:" tests src`).

`src/storage/ProjectStore.ts`: import from `../domain/notes`:
`NOTES_FOLDER, NOTES_INDEX, NOTES_INDEX_BODY, linkpathOf, noteContent, noteFileName, parseNotesIndex, sortNotes, splitFrontmatter, wikilink, type MissingNote, type NoteInfo, type NotesIndex`, and `today` is already imported from `../domain/adr`. Add a constant `const NOTE_GONE = "That note no longer exists";`. Add these members to the class (place them after the sketch methods):

```ts
  /** Project notes: .md files under notes/ at any depth, except the index and dot files or folders. */
  private projectNoteFiles(): TFile[] {
    const prefix = `${projectPath(this.root, NOTES_FOLDER)}/`;
    const index = projectPath(this.root, NOTES_INDEX);
    return this.app.vault.getFiles().filter((file) => {
      if (!file.path.startsWith(prefix) || file.path === index || file.extension !== "md") return false;
      return !file.path.slice(prefix.length).split("/").some((segment) => segment.startsWith("."));
    });
  }

  private isProjectNote(file: TFile): boolean {
    return this.projectNoteFiles().some((candidate) => candidate.path === file.path);
  }

  private indexPath(): string {
    return projectPath(this.root, NOTES_INDEX);
  }

  private resolveEntry(entry: string): TFile | null {
    const linkpath = linkpathOf(entry);
    if (!linkpath) return null;
    const file = this.app.metadataCache.getFirstLinkpathDest(linkpath, this.indexPath());
    return file && file.extension === "md" ? file : null;
  }

  private async readNotesIndex(): Promise<NotesIndex> {
    this.problemMap.delete(NOTES_INDEX);
    this.unreadable.delete(NOTES_INDEX);
    const file = this.file(NOTES_INDEX);
    if (!file) return { linked: [], report: [] };
    try {
      const { yaml } = splitFrontmatter(await this.app.vault.cachedRead(file));
      return parseNotesIndex(yaml === null ? null : parseYaml(yaml));
    } catch (error) {
      this.problemMap.set(NOTES_INDEX, `${NOTES_INDEX} could not be read: ${errorText(error)}`);
      this.unreadable.add(NOTES_INDEX);
      return { linked: [], report: [] };
    }
  }

  /** Applies `mutate` to the index's lists through processFrontMatter, creating the index first if needed. */
  private async updateNotesIndex(mutate: (index: NotesIndex) => NotesIndex): Promise<void> {
    await this.readNotesIndex();
    if (this.unreadable.has(NOTES_INDEX)) throw new Error(cannotSave(NOTES_INDEX));
    let file = this.file(NOTES_INDEX);
    if (!file) {
      await this.writeText(NOTES_INDEX, `---\nlinked: []\nreport: []\n---\n${NOTES_INDEX_BODY}`);
      file = this.file(NOTES_INDEX);
      if (!file) throw new Error(cannotSave(NOTES_INDEX));
    }
    await this.app.fileManager.processFrontMatter(file, (frontmatter: Record<string, unknown>) => {
      const next = mutate(parseNotesIndex(frontmatter));
      frontmatter.linked = next.linked;
      frontmatter.report = next.report;
    });
    await this.touchMeta();
  }

  /** True when `entry` points at `key`: the same raw entry, or the same resolved vault path. */
  private entryMatches(entry: string, key: string): boolean {
    return entry === key || this.resolveEntry(entry)?.path === key;
  }

  private info(file: TFile, source: NoteInfo["source"], reportPaths: Set<string>): NoteInfo {
    const notesPrefix = `${projectPath(this.root, NOTES_FOLDER)}/`;
    const parent = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "";
    const folder = source === "project" ? (parent + "/").slice(notesPrefix.length).replace(/\/$/, "") : parent;
    return { path: file.path, title: file.basename, folder, updatedAt: file.stat.mtime, source, inReport: reportPaths.has(file.path) };
  }

  /** Resolved linked notes as of the last listNotes() call. noteFile() and linkCandidates() read it synchronously. */
  private lastLinked: TFile[] = [];

  async listNotes(): Promise<{ notes: NoteInfo[]; missing: MissingNote[] }> {
    const index = await this.readNotesIndex();
    const reportPaths = new Set(index.report.map((entry) => this.resolveEntry(entry)?.path).filter((p): p is string => !!p));
    const project = this.projectNoteFiles().map((file) => this.info(file, "project", reportPaths));
    const seen = new Set(project.map((note) => note.path));
    const linked: NoteInfo[] = [];
    const linkedFiles: TFile[] = [];
    const missing: MissingNote[] = [];
    for (const entry of index.linked) {
      const file = this.resolveEntry(entry);
      if (!file) {
        missing.push({ entry, linkpath: linkpathOf(entry), inReport: index.report.includes(entry) });
      } else if (!seen.has(file.path)) {
        seen.add(file.path);
        linked.push(this.info(file, "linked", reportPaths));
        linkedFiles.push(file);
      }
    }
    this.lastLinked = linkedFiles;
    return { notes: [...sortNotes(project), ...sortNotes(linked)], missing };
  }

  /** The note's file, only if it is a project note or a linked note (as of the last listNotes()). */
  noteFile(path: string): TFile | null {
    const file = this.app.vault.getFileByPath(path);
    if (!file || file.extension !== "md") return null;
    if (this.isProjectNote(file)) return file;
    return this.lastLinked.some((linked) => linked.path === path) ? file : null;
  }

  async readNote(path: string): Promise<string> {
    await this.listNotes();
    const file = this.noteFile(path);
    if (!file) throw new Error(NOTE_GONE);
    return this.app.vault.cachedRead(file);
  }
```

Then the mutations (`linkNote` and `unlinkNote` end with `await this.listNotes()` so `lastLinked` stays current for `noteFile()` and `linkCandidates()`):

```ts
  createNote(title: string, templateId: string): Promise<NoteInfo> {
    return this.serialize(async () => {
      const name = noteFileName(title, (candidate) => this.file(`${NOTES_FOLDER}/${candidate}`) !== null);
      await this.writeText(`${NOTES_FOLDER}/${name}`, noteContent(templateId, title, today(), stringifyYaml));
      await this.touchMeta();
      const file = this.file(`${NOTES_FOLDER}/${name}`);
      if (!file) throw new Error(NOTE_GONE);
      return this.info(file, "project", new Set());
    });
  }

  deleteNote(path: string): Promise<void> {
    return this.serialize(async () => {
      const file = this.app.vault.getFileByPath(path);
      if (!file || !this.isProjectNote(file)) throw new Error(NOTE_GONE);
      // Read the report entries before trashing: once the file is gone, its wikilink no longer resolves to `path`.
      const index = this.file(NOTES_INDEX) ? await this.readNotesIndex() : null;
      const stale = index ? index.report.filter((entry) => this.entryMatches(entry, path)) : [];
      await this.app.fileManager.trashFile(file);
      if (stale.length) {
        await this.updateNotesIndex((current) => ({ ...current, report: current.report.filter((entry) => !stale.includes(entry)) }));
      } else {
        await this.touchMeta();
      }
    });
  }

  linkNote(path: string): Promise<void> {
    return this.serialize(async () => {
      const file = this.app.vault.getFileByPath(path);
      if (!file || file.extension !== "md") throw new Error(NOTE_GONE);
      if (file.path.startsWith(`${this.root}/`)) throw new Error("Choose a note outside this project");
      const entry = wikilink(this.app.metadataCache.fileToLinktext(file, this.indexPath(), true));
      await this.updateNotesIndex((index) =>
        index.linked.some((existing) => this.entryMatches(existing, file.path)) ? index : { ...index, linked: [...index.linked, entry] },
      );
      await this.listNotes();
    });
  }

  unlinkNote(key: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateNotesIndex((index) => ({
        linked: index.linked.filter((entry) => !this.entryMatches(entry, key)),
        report: index.report.filter((entry) => !this.entryMatches(entry, key)),
      }));
      await this.listNotes();
    });
  }

  setInReport(key: string, include: boolean): Promise<void> {
    return this.serialize(async () => {
      const file = this.app.vault.getFileByPath(key);
      await this.updateNotesIndex((index) => {
        const without = index.report.filter((entry) => !this.entryMatches(entry, key));
        if (!include) return { ...index, report: without };
        if (!file) throw new Error(NOTE_GONE);
        const entry = wikilink(this.app.metadataCache.fileToLinktext(file, this.indexPath(), true));
        return { ...index, report: [...without, entry] };
      });
    });
  }

  linkCandidates(): TFile[] {
    const linked = new Set(this.lastLinked.map((file) => file.path));
    return this.app.vault
      .getFiles()
      .filter((file) => file.extension === "md" && !file.path.startsWith(`${this.root}/`) && !linked.has(file.path))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  /** The report list, resolved, with link text relative to `fromRelative` (a project-relative path). */
  async reportNotes(fromRelative: string): Promise<{ title: string; missing: boolean; linktext: string; path: string | null; markdown: string }[]> {
    const index = await this.readNotesIndex();
    const from = projectPath(this.root, fromRelative);
    const out = [];
    for (const entry of index.report) {
      const file = this.resolveEntry(entry);
      if (!file) {
        const linkpath = linkpathOf(entry);
        out.push({ title: linkpath.split("/").pop() ?? linkpath, missing: true, linktext: linkpath, path: null, markdown: "" });
      } else {
        out.push({
          title: file.basename,
          missing: false,
          linktext: this.app.metadataCache.fileToLinktext(file, from, true),
          path: file.path,
          markdown: await this.app.vault.cachedRead(file),
        });
      }
    }
    return out;
  }
```

`deleteNote` only touches the index when the deleted note was on the report list.

In `loadAll()`, after `sketchCount:` add `noteCount: await this.countNotes(),` — implement:

```ts
  private async countNotes(): Promise<number> {
    const { notes } = await this.listNotes();
    return notes.length;
  }
```

(`loadAll` returns an object literal; compute `const noteCount = await this.countNotes();` before the `return` and add `noteCount,`.)

- [ ] **Step 5: Run the tests**

Run: `npx vitest run tests/storage/ProjectStore.notes.test.ts && npm run typecheck && npm test`
Expected: PASS. Fix any snapshot/summary literals the typecheck flags by adding `noteCount: 0` / `notes: 0`.

- [ ] **Step 6: Commit**

```bash
git add src/storage src/domain/types.ts src/domain/summary.ts tests
git commit -m "feat: store project notes and the notes index

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 3: Notes module UI

**Files:**
- Create: `src/ui/notes/NotesModule.svelte`, `src/ui/notes/NotesList.svelte`, `src/ui/notes/NotePreview.svelte`, `src/ui/notes/NewNoteModal.ts`, `src/ui/notes/LinkNoteModal.ts`
- Modify: `src/ui/modules.ts`, `src/ui/host.ts`, `src/ui/ProjectShell.svelte`, `src/ui/field-help.ts`, `styles.css`, `tests/ui/field-help.test.ts`
- Test: `tests/ui/notes/NotesModule.test.ts`, `tests/ui/notes/NewNoteModal.test.ts`, `tests/ui/notes/NotePreview.test.ts`

**Interfaces:**
- Consumes: Task 2's store methods; `openInNewTab`, `revealInExplorer` (`src/ui/obsidian-actions.ts`); `confirmAction` (`src/ui/modals/ConfirmModal`); `fieldHelp` (`src/ui/components/help`).
- Produces: module id `"notes"`; route conventions used by Task 4: `item === ""` opens New note; `tab === "link"` opens the link picker; `item` is a note's vault path, or a raw missing entry (starts with `[[`).

- [ ] **Step 1: Write the failing tests**

```ts
// tests/ui/notes/NewNoteModal.test.ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { NOTE_TEMPLATES } from "../../../src/domain/notes";
import { NewNoteModal } from "../../../src/ui/notes/NewNoteModal";
import { makeApp } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

describe("NewNoteModal", () => {
  it("offers the templates and submits name and template", async () => {
    const onsubmit = vi.fn(async () => true);
    new NewNoteModal(makeApp().app, onsubmit).open();
    expect(modals[0].titleEl.textContent).toBe("New note");
    expect([...settingNamed("Template").dropdowns[0].options.keys()]).toEqual(NOTE_TEMPLATES.map((t) => t.id));
    settingNamed("Name").texts[0].change("Platform sync");
    settingNamed("Template").dropdowns[0].change("meeting");
    await settingNamed("Create").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledWith("Platform sync", "meeting");
    expect(modals[0].isOpen).toBe(false);
  });

  it("ignores Create while a submit is running", async () => {
    let finish!: (ok: boolean) => void;
    const onsubmit = vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve)));
    new NewNoteModal(makeApp().app, onsubmit).open();
    const first = settingNamed("Create").buttons[0].click();
    await settingNamed("Create").buttons[0].click();
    expect(onsubmit).toHaveBeenCalledTimes(1);
    finish(true);
    await first;
  });
});
```

```ts
// tests/ui/notes/NotesModule.test.ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { modals, resetObsidianStandIn, settingNamed } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import NotesModule from "../../../src/ui/notes/NotesModule.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup(item: string | null = null, tab: string | null = null) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/notes/Kickoff.md", "# Kickoff\n");
  await env.vault.seed("P/notes/meetings/Sync.md", "# Sync\n");
  await env.vault.seed("Team/Weekly.md", "# Weekly\n");
  await env.vault.seed("P/notes/_index.md", '---\nlinked:\n  - "[[Weekly]]"\n  - "[[Gone]]"\nreport:\n  - "[[Kickoff]]"\n---\n');
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  const onroute = vi.fn();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), confirmLeave: async () => true };
  const target = render(NotesModule, { host, project, item, tab, onroute });
  await vi.waitFor(() => expect(target.querySelector(".ac-note-row")).not.toBeNull());
  return { ...env, project, target, onroute };
}

describe("NotesModule", () => {
  it("lists project notes and linked notes in two groups, with badges and missing entries", async () => {
    const { target } = await setup();
    const groups = [...target.querySelectorAll(".ac-notes-group")];
    expect(groups.map((g) => g.querySelector("h4")?.textContent)).toEqual(["In this project", "Linked from the vault"]);
    const rows = (i: number) => [...groups[i].querySelectorAll(".ac-note-row")].map((r) => r.querySelector("strong")?.textContent);
    expect(rows(0).sort()).toEqual(["Kickoff", "Sync"]);
    expect(rows(1)).toEqual(["Weekly", "Gone"]);
    expect(groups[0].textContent).toContain("meetings");
    expect(groups[0].textContent).toContain("In report");
    expect(groups[1].textContent).toContain("Missing");
  });

  it("filters by title", async () => {
    const { target } = await setup();
    const search = target.querySelector<HTMLInputElement>(".ac-notes-search")!;
    search.value = "kick";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await vi.waitFor(() => expect(target.querySelectorAll(".ac-note-row")).toHaveLength(1));
  });

  it("routes to a note on click", async () => {
    const { target, onroute } = await setup();
    const row = [...target.querySelectorAll<HTMLButtonElement>(".ac-note-row")].find((r) => r.textContent?.includes("Weekly"))!;
    click(row);
    expect(onroute).toHaveBeenCalledWith("Team/Weekly.md", null);
  });

  it("creates a note from the New note dialog and opens it", async () => {
    const { target, onroute, vault } = await setup();
    click(target.querySelector<HTMLButtonElement>(".ac-new-note")!);
    settingNamed("Name").texts[0].change("Platform sync");
    settingNamed("Template").dropdowns[0].change("meeting");
    await settingNamed("Create").buttons[0].click();
    await vi.waitFor(() => expect(onroute).toHaveBeenCalledWith("P/notes/Platform sync.md", null));
    expect(vault.text("P/notes/Platform sync.md")).toContain("## Agenda");
  });

  it("opens the New note dialog when routed with item \"\", and the link picker with tab \"link\"", async () => {
    const fresh = await setup("");
    await vi.waitFor(() => expect(modals.at(-1)?.titleEl.textContent).toBe("New note"));
    expect(fresh.onroute).toHaveBeenCalledWith(null, null);
    resetObsidianStandIn();
    const link = await setup(null, "link");
    await vi.waitFor(() => expect(modals.at(-1)).toBeDefined());
    const picker = modals.at(-1) as unknown as { getItems(): { path: string }[]; choose(text: string): void };
    expect(picker.getItems().map((f) => f.path)).toEqual([]);
    expect(link.onroute).toHaveBeenCalledWith(null, null);
  });
});
```

```ts
// tests/ui/notes/NotePreview.test.ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { markdownRenders, resetObsidianStandIn } from "obsidian";
import { ProjectStore } from "../../../src/storage/ProjectStore";
import NotePreview from "../../../src/ui/notes/NotePreview.svelte";
import { ProjectState } from "../../../src/ui/state";
import { click, render } from "../../support/svelte";
import { makeApp, seedProject } from "../../support/vault";

beforeEach(() => resetObsidianStandIn());

async function setup(path: string) {
  const env = makeApp();
  await seedProject(env.vault, "P");
  await env.vault.seed("P/notes/Kickoff.md", "# Kickoff\nHello\n");
  await env.vault.seed("Team/Weekly.md", "# Weekly\n");
  const project = new ProjectState(await ProjectStore.open(env.app, "P"));
  await project.reload();
  await project.store.linkNote("Team/Weekly.md");
  const { notes } = await project.store.listNotes();
  const note = notes.find((n) => n.path === path)!;
  const onclosed = vi.fn();
  const host = { app: env.app, plugin: {}, setProject: vi.fn(), persist: vi.fn(), confirmLeave: async () => true };
  const target = render(NotePreview, { host, project, note, onclosed });
  await vi.waitFor(() => expect(markdownRenders.length).toBeGreaterThan(0));
  return { ...env, project, target, onclosed };
}

describe("NotePreview", () => {
  it("renders the note with Obsidian's renderer and the note as source path", async () => {
    const { target } = await setup("P/notes/Kickoff.md");
    expect(markdownRenders.at(-1)).toEqual({ markdown: "# Kickoff\nHello\n", sourcePath: "P/notes/Kickoff.md" });
    expect(target.querySelector(".ac-note-body pre")?.textContent).toContain("Hello");
    expect(target.querySelector(".ac-note-delete")).not.toBeNull();
    expect(target.querySelector(".ac-note-unlink")).toBeNull();
  });

  it("re-renders when the note changes on disk", async () => {
    const { vault } = await setup("P/notes/Kickoff.md");
    await vault.modify(vault.getFileByPath("P/notes/Kickoff.md")!, "# Kickoff\nChanged\n");
    await vi.waitFor(() => expect(markdownRenders.at(-1)?.markdown).toContain("Changed"));
  });

  it("toggles Include in report", async () => {
    const { target, vault } = await setup("P/notes/Kickoff.md");
    const toggle = target.querySelector<HTMLInputElement>(".ac-note-in-report input")!;
    toggle.checked = true;
    toggle.dispatchEvent(new Event("change", { bubbles: true }));
    await vi.waitFor(() => expect(vault.text("P/notes/_index.md")).toContain("[[Kickoff]]"));
  });

  it("offers Unlink for a linked note, not Delete", async () => {
    const { target, vault, onclosed } = await setup("Team/Weekly.md");
    expect(target.querySelector(".ac-note-delete")).toBeNull();
    click(target.querySelector<HTMLButtonElement>(".ac-note-unlink")!);
    await vi.waitFor(() => expect(onclosed).toHaveBeenCalled());
    expect(vault.text("P/notes/_index.md")).not.toContain("Weekly");
    expect(vault.getFileByPath("Team/Weekly.md")).not.toBeNull();
  });

  it("opens the note in a new tab", async () => {
    const { target, workspace } = await setup("P/notes/Kickoff.md");
    click(target.querySelector<HTMLButtonElement>(".ac-note-open")!);
    await vi.waitFor(() => expect(workspace.leaves.at(-1)?.viewState).toEqual({ file: "P/notes/Kickoff.md" }));
  });
});
```

In `tests/ui/field-help.test.ts`, add next to the "new diagram" dialog check:

```ts
    resetObsidianStandIn();
    new NewNoteModal(app, vi.fn()).open();
    expectDialog(["Name", "Template"], ["Create"]);
```

with `import { NewNoteModal } from "../../src/ui/notes/NewNoteModal";`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run tests/ui/notes tests/ui/field-help.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement the dialogs**

```ts
// src/ui/notes/NewNoteModal.ts
import { Modal, Setting, type App } from "obsidian";
import { NOTE_TEMPLATES } from "../../domain/notes";
import { fieldHelp } from "../components/help";

export class NewNoteModal extends Modal {
  private title = "";
  private templateId = NOTE_TEMPLATES[0].id;
  private submitting = false;

  constructor(app: App, private readonly onsubmit: (title: string, templateId: string) => Promise<boolean>) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText("New note");
    fieldHelp(new Setting(this.contentEl).setName("Name"), "note.name").addText((text) =>
      text.setPlaceholder("Platform sync").onChange((value) => (this.title = value)),
    );
    fieldHelp(new Setting(this.contentEl).setName("Template"), "note.template").addDropdown((dropdown) => {
      for (const template of NOTE_TEMPLATES) dropdown.addOption(template.id, template.label);
      dropdown.setValue(this.templateId).onChange((value) => (this.templateId = value));
    });
    new Setting(this.contentEl).setName("Create").addButton((button) =>
      button
        .setButtonText("Create")
        .setCta()
        .onClick(async () => {
          if (this.submitting) return;
          this.submitting = true;
          try {
            if (await this.onsubmit(this.title, this.templateId)) this.close();
          } finally {
            this.submitting = false;
          }
        }),
    );
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
```

```ts
// src/ui/notes/LinkNoteModal.ts
import { FuzzySuggestModal, type App, type TFile } from "obsidian";

/** Picks a vault note outside the project to link into it. */
export class LinkNoteModal extends FuzzySuggestModal<TFile> {
  constructor(app: App, private readonly files: TFile[], private readonly onChoose: (file: TFile) => void) {
    super(app);
    this.setPlaceholder("Link a note from the vault");
  }
  getItems(): TFile[] {
    return this.files;
  }
  getItemText(file: TFile): string {
    return file.path.replace(/\.md$/, "");
  }
  onChooseItem(file: TFile): void {
    this.onChoose(file);
  }
}
```

`src/ui/field-help.ts`, after the `sketch.*` entries:

```ts
  "note.name": "The note's title. It becomes the file name in the project's notes folder, kept readable.",
  "note.template": "A starting structure: Blank, or headings and properties for a meeting, an interview, research or a design review.",
```

- [ ] **Step 4: Implement the list and preview components**

```svelte
<!-- src/ui/notes/NotesList.svelte -->
<script lang="ts">
  import { filterNotes, type MissingNote, type NoteInfo } from "../../domain/notes";

  let {
    notes,
    missing,
    active,
    onopen,
    onnew,
    onlink,
  }: {
    notes: NoteInfo[];
    missing: MissingNote[];
    active: string | null;
    onopen: (key: string) => void;
    onnew: () => void;
    onlink: () => void;
  } = $props();
  let query = $state("");
  let project = $derived(filterNotes(notes.filter((n) => n.source === "project"), query));
  let linked = $derived(filterNotes(notes.filter((n) => n.source === "linked"), query));
  let gone = $derived(missing.filter((m) => m.linkpath.toLowerCase().includes(query.trim().toLowerCase())));
</script>

<aside class="ac-file-list ac-notes-list">
  <div class="ac-file-list-header">
    <strong>Notes</strong>
    <span class="ac-spacer"></span>
    <button class="ac-new-note" onclick={onnew}>New note</button>
    <button class="ac-link-note" onclick={onlink}>Link existing note</button>
  </div>
  <input class="ac-notes-search" type="search" placeholder="Search notes" aria-label="Search notes" bind:value={query} />
  <section class="ac-notes-group">
    <h4>In this project</h4>
    {#if project.length === 0}<p class="ac-muted">No notes in this project yet.</p>{/if}
    {#each project as note (note.path)}
      <button class="ac-style-row ac-note-row" class:is-active={note.path === active} onclick={() => onopen(note.path)}>
        <span class="ac-style-text">
          <span class="ac-file-title"><strong>{note.title}</strong>{#if note.inReport}<span class="ac-badge ac-badge-blue ac-file-badge">In report</span>{/if}</span>
          {#if note.folder}<span class="ac-muted">{note.folder}</span>{/if}
        </span>
      </button>
    {/each}
  </section>
  <section class="ac-notes-group">
    <h4>Linked from the vault</h4>
    {#if linked.length === 0 && gone.length === 0}<p class="ac-muted">No linked notes.</p>{/if}
    {#each linked as note (note.path)}
      <button class="ac-style-row ac-note-row" class:is-active={note.path === active} onclick={() => onopen(note.path)}>
        <span class="ac-style-text">
          <span class="ac-file-title"><strong>{note.title}</strong>{#if note.inReport}<span class="ac-badge ac-badge-blue ac-file-badge">In report</span>{/if}</span>
          <span class="ac-muted">{note.folder || "Vault root"}</span>
        </span>
      </button>
    {/each}
    {#each gone as item (item.entry)}
      <button class="ac-style-row ac-note-row" class:is-active={item.entry === active} onclick={() => onopen(item.entry)}>
        <span class="ac-style-text">
          <span class="ac-file-title"><strong>{item.linkpath.split("/").pop()}</strong><span class="ac-badge ac-badge-red ac-file-badge">Missing</span></span>
        </span>
      </button>
    {/each}
  </section>
</aside>
```

```svelte
<!-- src/ui/notes/NotePreview.svelte -->
<script lang="ts">
  import { Component, MarkdownRenderer, Notice } from "obsidian";
  import { onDestroy, onMount } from "svelte";
  import type { NoteInfo } from "../../domain/notes";
  import { errorText } from "../../domain/errors";
  import type { WorkspaceHost } from "../host";
  import { confirmAction } from "../modals/ConfirmModal";
  import { openInNewTab, revealInExplorer } from "../obsidian-actions";
  import type { ProjectState } from "../state";

  let { host, project, note, onclosed }: { host: WorkspaceHost; project: ProjectState; note: NoteInfo; onclosed: () => void } = $props();

  let body: HTMLElement;
  let owner: Component | null = null;
  // svelte-ignore state_referenced_locally -- the preview is keyed on the note, so these are fixed
  let inReport = $state(note.inReport);

  async function render(): Promise<void> {
    owner?.unload();
    owner = new Component();
    owner.load();
    body.empty();
    try {
      await MarkdownRenderer.render(host.app, await project.store.readNote(note.path), body, note.path, owner);
    } catch (error) {
      body.createEl("p", { cls: "ac-warning", text: errorText(error) });
    }
  }

  function file() {
    return host.app.vault.getFileByPath(note.path);
  }

  function onBodyClick(event: MouseEvent): void {
    const link = (event.target as HTMLElement).closest("a.internal-link");
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute("data-href") ?? link.getAttribute("href") ?? "";
    void host.app.workspace.openLinkText(href, note.path, event.metaKey || event.ctrlKey);
  }

  async function open(split: boolean): Promise<void> {
    const target = file();
    if (!target) return;
    if (split) await host.app.workspace.getLeaf("split", "vertical").openFile(target);
    else await openInNewTab(host.app, target);
  }

  function reveal(): void {
    const target = file();
    if (target && !revealInExplorer(host.app, target)) new Notice("The file explorer is not available");
  }

  async function toggleReport(event: Event): Promise<void> {
    const include = (event.currentTarget as HTMLInputElement).checked;
    const result = await project.run((store) => store.setInReport(note.path, include));
    if (result.ok) inReport = include;
  }

  async function unlink(): Promise<void> {
    const result = await project.run((store) => store.unlinkNote(note.path));
    if (result.ok) onclosed();
  }

  async function remove(): Promise<void> {
    const ok = await confirmAction(host.app, { title: "Delete this note?", message: `${note.title} will be moved to the trash.`, confirmText: "Delete" });
    if (!ok) return;
    const result = await project.run((store) => store.deleteNote(note.path));
    if (result.ok) onclosed();
  }

  const ref = host.app.vault.on("modify", (changed: { path: string }) => {
    if (changed.path === note.path) void render();
  });

  onMount(() => void render());
  onDestroy(() => {
    host.app.vault.offref(ref);
    owner?.unload();
  });
</script>

<div class="ac-note-preview">
  <div class="ac-note-header">
    <div>
      <h3>{note.title}</h3>
      <span class="ac-muted">{note.path}</span>
    </div>
    <label class="ac-note-in-report"><input type="checkbox" checked={inReport} onchange={toggleReport} /> Include in report</label>
  </div>
  <div class="ac-actions">
    <button class="ac-note-open" onclick={() => void open(false)}>Open</button>
    <button class="ac-note-open-right" onclick={() => void open(true)}>Open to the right</button>
    <button class="ac-note-reveal" onclick={reveal}>Reveal in file explorer</button>
    {#if note.source === "linked"}
      <button class="ac-note-unlink" onclick={() => void unlink()}>Unlink</button>
    {:else}
      <button class="ac-note-delete mod-warning" onclick={() => void remove()}>Delete</button>
    {/if}
  </div>
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -- link clicks are delegated; keyboard users activate the links themselves -->
  <div class="ac-note-body markdown-rendered" bind:this={body} onclick={onBodyClick}></div>
</div>
```

If `project.run` returns a different shape than `{ ok: boolean }`, check `src/ui/state.ts` (`run` is used the same way by `DiagramsModule.svelte`). If the stand-in workspace lacks `openLinkText` or `getLeaf("split", …)`, that only matters for tests that click those; the test above clicks only Open.

- [ ] **Step 5: Implement the module and register it**

```svelte
<!-- src/ui/notes/NotesModule.svelte -->
<script lang="ts">
  import { onMount } from "svelte";
  import type { MissingNote, NoteInfo } from "../../domain/notes";
  import type { WorkspaceHost } from "../host";
  import type { ProjectState } from "../state";
  import { LinkNoteModal } from "./LinkNoteModal";
  import { NewNoteModal } from "./NewNoteModal";
  import NotePreview from "./NotePreview.svelte";
  import NotesList from "./NotesList.svelte";

  let {
    host,
    project,
    item,
    tab,
    onroute,
  }: { host: WorkspaceHost; project: ProjectState; item: string | null; tab: string | null; onroute: (item: string | null, tab: string | null) => void } =
    $props();

  // svelte-ignore state_referenced_locally -- the component is remounted when the project changes
  const current = project.current;
  let notes = $state<NoteInfo[]>([]);
  let missing = $state<MissingNote[]>([]);

  $effect(() => {
    void $current;
    void project.store.listNotes().then((result) => {
      notes = result.notes;
      missing = result.missing;
    });
  });

  let selected = $derived(item ? notes.find((note) => note.path === item) ?? null : null);
  let selectedMissing = $derived(item ? missing.find((entry) => entry.entry === item) ?? null : null);

  function openNew(): void {
    new NewNoteModal(host.app, async (title, templateId) => {
      const result = await project.run((store) => store.createNote(title, templateId));
      if (result.ok) onroute(result.value.path, null);
      return result.ok;
    }).open();
  }

  async function openLink(): Promise<void> {
    await project.store.listNotes();
    new LinkNoteModal(host.app, project.store.linkCandidates(), (file) => {
      void project.run((store) => store.linkNote(file.path)).then((result) => {
        if (result.ok) onroute(file.path, null);
      });
    }).open();
  }

  async function removeMissing(entry: string): Promise<void> {
    const result = await project.run((store) => store.unlinkNote(entry));
    if (result.ok) onroute(null, null);
  }

  onMount(() => {
    // svelte-ignore state_referenced_locally -- the "" item and "link" tab routes (from commands) are handled once
    if (item === "") {
      onroute(null, null);
      openNew();
    } else if (tab === "link") {
      onroute(null, null);
      void openLink();
    }
  });
</script>

<div class="ac-split">
  <NotesList {notes} {missing} active={item} onopen={(key) => onroute(key, null)} onnew={openNew} onlink={() => void openLink()} />
  <div class="ac-note-main">
    {#if selected}
      {#key selected.path}
        <NotePreview {host} {project} note={selected} onclosed={() => onroute(null, null)} />
      {/key}
    {:else if selectedMissing}
      <div class="ac-empty">
        <p><strong>This note can no longer be found</strong></p>
        <p class="ac-muted">{selectedMissing.entry}</p>
        <button class="ac-note-remove-missing" onclick={() => void removeMissing(selectedMissing.entry)}>Remove</button>
      </div>
    {:else}
      <div class="ac-empty">
        <p><strong>No note open</strong></p>
        <p>Keep meeting notes, interviews and research with the project, or link notes from elsewhere in the vault.</p>
      </div>
    {/if}
  </div>
</div>
```

Register the module:
- `src/ui/modules.ts`: append `{ id: "notes", title: "Notes", icon: "notebook-pen", enabled: true },` after `sketches`.
- `src/ui/host.ts`: add `"notes"` to `ModuleId` and to `MODULE_IDS` (after `"sketches"`).
- `src/ui/ProjectShell.svelte`: `import NotesModule from "./notes/NotesModule.svelte";` and after the sketches branch:

```svelte
    {:else if route.module === "notes"}
      <NotesModule {host} {project} item={route.item} tab={route.tab} onroute={(item, tab) => go("notes", item, tab)} />
```

`styles.css` (append near the diagram/sketch list styles):

```css
.ac-notes-list { display: flex; flex-direction: column; gap: var(--size-2-2); }
.ac-notes-search { width: 100%; }
.ac-notes-group h4 { margin: var(--size-4-2) 0 var(--size-2-2); font-size: var(--font-ui-smaller); text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-muted); }
.ac-note-main { flex: 1; min-width: 0; overflow: auto; padding: 0 var(--size-4-3); }
.ac-note-header { display: flex; justify-content: space-between; align-items: flex-start; gap: var(--size-4-3); }
.ac-note-header h3 { margin: 0; }
.ac-note-in-report { display: inline-flex; align-items: center; gap: var(--size-2-2); white-space: nowrap; }
.ac-note-body { margin-top: var(--size-4-3); border-top: var(--border-width) solid var(--background-modifier-border); padding-top: var(--size-4-3); }
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run tests/ui/notes tests/ui/field-help.test.ts && npm run typecheck && npm test`
Expected: PASS. If a test about the module list (e.g. `tests/ui/modules.test.ts` or a WorkspaceView test) asserts the module ids, add `"notes"` to its expectation.

- [ ] **Step 7: Commit**

```bash
git add src/ui src/ui/field-help.ts styles.css tests/ui
git commit -m "feat: Notes module: list, preview, new and linked notes

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 4: Commands, Overview tile and README

**Files:**
- Modify: `src/main.ts`, `src/ui/overview/tiles.ts`, `README.md`
- Test: `tests/main.test.ts`, `tests/ui/overview/*` (whichever asserts tiles; find with `grep -rln "buildTiles" tests`)

**Interfaces:**
- Consumes: route conventions from Task 3; `summary.counts.notes` from Task 2.

- [ ] **Step 1: Write the failing tests**

In the tiles test, add:

```ts
  it("includes a Notes tile", () => {
    const tiles = buildTiles({ ...summaryFixture, counts: { ...summaryFixture.counts, notes: 4 } });
    expect(tiles.at(-1)).toMatchObject({ label: "Notes", module: "notes", count: 4, enabled: true });
  });
```

(Use the summary fixture the existing tile test uses; if it builds one inline, copy that.)

In `tests/main.test.ts`, next to the existing command assertions:

```ts
  it("registers the notes commands", async () => {
    const plugin = await loadedPlugin(); // use the helper this file already uses to construct and load the plugin
    expect(plugin.commands.map((c) => c.id)).toEqual(expect.arrayContaining(["new-note", "link-note"]));
  });
```

and, where the file tests that a command calls `openRoute`, add the expectations:
`new-note` → `{ module: "notes", item: "", tab: null }`, `link-note` → `{ module: "notes", item: null, tab: "link" }`.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run tests/main.test.ts tests/ui/overview`
Expected: FAIL.

- [ ] **Step 3: Implement**

`src/main.ts`, after the `new-sketch` command:

```ts
    this.addCommand({ id: "new-note", name: "New note", callback: () => void this.openRoute({ module: "notes", item: "", tab: null }) });
    this.addCommand({ id: "link-note", name: "Link existing note", callback: () => void this.openRoute({ module: "notes", item: null, tab: "link" }) });
```

`src/ui/overview/tiles.ts`, after the Sketches row:

```ts
    { label: "Notes", detail: "Meeting notes, research and linked vault notes", module: "notes", count: summary.counts.notes },
```

`README.md`:
- Features list, after **Sketches**: `- **Notes**: Markdown notes kept in the project's \`notes/\` folder (any depth), created from templates (Blank, Meeting, Stakeholder interview, Research / spike, Design review), and existing vault notes linked into the project without changing them. Notes preview here and open in Obsidian's editor. Mark notes "Include in report" to add them to the report. Linked notes are tracked as wikilinks in \`notes/_index.md\`, so Obsidian keeps them current when notes are renamed or moved (with "Automatically update internal links" on).`
- Commands table: `| New note | Opens the new note dialog in the active project. |` and `| Link existing note | Picks a vault note to link into the active project. |`
- Folder layout: add `  notes/` after `  sketches/`.

- [ ] **Step 4: Run the tests**

Run: `npm run typecheck && npm test`
Expected: PASS (update any Overview test that counts tiles).

- [ ] **Step 5: Commit**

```bash
git add src/main.ts src/ui/overview/tiles.ts README.md tests
git commit -m "feat: notes commands and Overview tile

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

## Stage 2 — Notes in the report

### Task 5: Note Markdown converter

**Files:**
- Create: `src/domain/note-markdown.ts`
- Test: `tests/domain/note-markdown.test.ts`

**Interfaces:**
- Produces (used by Tasks 6, 7):

```ts
export type NoteBlock =
  | { kind: "h4"; text: string }
  | { kind: "p"; text: string; muted?: boolean }
  | { kind: "list"; items: string[]; ordered: boolean }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "code"; lang: string; text: string }
  | { kind: "diagram"; type: string; source: string }
  | { kind: "embed"; target: string; name: string };
export function noteToBlocks(markdown: string): NoteBlock[];
export function inlineText(text: string): string;
export const DIAGRAM_FENCES: Record<string, string>; // fence language → diagram type
```

- [ ] **Step 1: Write the failing test**

```ts
// tests/domain/note-markdown.test.ts
import { describe, expect, it } from "vitest";
import { inlineText, noteToBlocks } from "../../src/domain/note-markdown";

describe("noteToBlocks", () => {
  it("strips frontmatter and maps headings to h4 and paragraphs", () => {
    expect(noteToBlocks("---\ndate: 2026-11-29\n---\n# Title\n\nFirst line\nsecond line\n\n### Sub ###\n")).toEqual([
      { kind: "h4", text: "Title" },
      { kind: "p", text: "First line\nsecond line" },
      { kind: "h4", text: "Sub" },
    ]);
  });

  it("maps bullet, numbered and task lists", () => {
    expect(noteToBlocks("- a\n- **b**\n  - nested\n\n1. one\n2) two\n\n- [ ] todo\n- [x] done\n")).toEqual([
      { kind: "list", items: ["a", "b", "nested"], ordered: false },
      { kind: "list", items: ["one", "two"], ordered: true },
      { kind: "list", items: ["☐ todo", "☑ done"], ordered: false },
    ]);
  });

  it("maps tables", () => {
    expect(noteToBlocks("| A | B |\n| --- | :-: |\n| 1 | [[x\\|y]] |\n| 2 | `c` |\n")).toEqual([
      { kind: "table", head: ["A", "B"], rows: [["1", "y"], ["2", "c"]] },
    ]);
  });

  it("maps quotes and callouts to muted paragraphs", () => {
    expect(noteToBlocks("> [!warning] Careful\n> Mind the gap\n\n> plain quote\n")).toEqual([
      { kind: "p", text: "Careful\nMind the gap", muted: true },
      { kind: "p", text: "plain quote", muted: true },
    ]);
  });

  it("maps code fences, diagram fences, and unterminated fences", () => {
    expect(noteToBlocks("```ts\nconst a = 1;\n```\n\n~~~mermaid\nflowchart LR\n~~~\n\n```dot\ndigraph{}\n```\n\n```\nopen")).toEqual([
      { kind: "code", lang: "ts", text: "const a = 1;" },
      { kind: "diagram", type: "mermaid", source: "flowchart LR" },
      { kind: "diagram", type: "graphviz", source: "digraph{}" },
      { kind: "code", lang: "", text: "open" },
    ]);
  });

  it("keeps a longer fence open past a shorter one", () => {
    expect(noteToBlocks("````md\n```\ninner\n```\n````\n")).toEqual([{ kind: "code", lang: "md", text: "```\ninner\n```" }]);
  });

  it("turns standalone embeds into embed blocks, including Markdown images and remote ones", () => {
    expect(noteToBlocks("![[context.puml]]\n![[photo.png|300]] ![[Note#Heading]]\n![Alt](images/a%20b.png)\n![x](https://example.com/x.png)\n")).toEqual([
      { kind: "embed", target: "context.puml", name: "context.puml" },
      { kind: "embed", target: "photo.png", name: "photo.png" },
      { kind: "embed", target: "Note", name: "Note#Heading" },
      { kind: "embed", target: "images/a b.png", name: "Alt" },
      { kind: "embed", target: "https://example.com/x.png", name: "x" },
    ]);
  });

  it("keeps raw HTML and script as text, and skips horizontal rules", () => {
    expect(noteToBlocks("<div onclick=\"x()\">hi</div>\n\n***\n\n<script>alert(1)</script>\n")).toEqual([
      { kind: "p", text: "<div onclick=\"x()\">hi</div>" },
      { kind: "p", text: "<script>alert(1)</script>" },
    ]);
  });

  it("survives empty input and very long lines", () => {
    expect(noteToBlocks("")).toEqual([]);
    const long = "word ".repeat(5000).trim();
    expect(noteToBlocks(long)).toEqual([{ kind: "p", text: long }]);
  });
});

describe("inlineText", () => {
  it("reduces inline Markdown to display text", () => {
    expect(inlineText("**bold** _it_ *em* ~~gone~~ ==hi== `code`")).toBe("bold it em gone hi code");
    expect(inlineText("See [[Team/Sync|the sync]], [[Spike#Findings]] and [docs](https://x.y)")).toBe("See the sync, Spike and docs");
    expect(inlineText("inline ![[pic.png]] here")).toBe("inline [Embedded: pic.png] here");
    expect(inlineText("snake_case_name stays")).toBe("snake_case_name stays");
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run tests/domain/note-markdown.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

```ts
// src/domain/note-markdown.ts
import { DIAGRAM_TYPE_EXTENSIONS } from "./diagrams";
import { splitFrontmatter } from "./notes";

export type NoteBlock =
  | { kind: "h4"; text: string }
  | { kind: "p"; text: string; muted?: boolean }
  | { kind: "list"; items: string[]; ordered: boolean }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "code"; lang: string; text: string }
  | { kind: "diagram"; type: string; source: string }
  | { kind: "embed"; target: string; name: string };

/** Fence languages that are app diagram types (Excalidraw is a file format, not a fence). */
export const DIAGRAM_FENCES: Record<string, string> = {
  ...Object.fromEntries(Object.keys(DIAGRAM_TYPE_EXTENSIONS).filter((type) => type !== "excalidraw").map((type) => [type, type])),
  dot: "graphviz",
};

const FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([\w+-]*)/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
const LIST = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const QUOTE = /^\s{0,3}>\s?(.*)$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const TABLE_DIVIDER = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const EMBED = /!\[\[([^\]]+)\]\]|!\[([^\]]*)\]\(([^)\s]+)\)/g;
const EMBED_LINE = /^\s*(?:(?:!\[\[[^\]]+\]\]|!\[[^\]]*\]\([^)\s]+\))\s*)+$/;

function safeDecode(value: string): string {
  try {
    return decodeURI(value);
  } catch {
    return value;
  }
}

function embedOf(match: RegExpExecArray): { target: string; name: string } {
  if (match[1] !== undefined) {
    const inner = match[1].split("|")[0].trim();
    return { target: inner.split("#")[0].trim(), name: inner };
  }
  const target = safeDecode(match[3]);
  return { target, name: match[2].trim() || target.split("/").pop() || target };
}

/** Inline Markdown → display text: links show their text, emphasis markers go, embeds become a short note. */
export function inlineText(text: string): string {
  return text
    .replace(EMBED, (...args) => `[Embedded: ${embedOf(args as unknown as RegExpExecArray).name}]`)
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]#]+)(?:#[^\]]*)?\]\]/g, (_, path: string) => path.split("/").pop() ?? path)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/==(.+?)==/g, "$1")
    .replace(/(^|[\s(])([*_])(\S(?:.*?\S)?)\2(?=$|[\s).,!?:;])/g, "$1$3");
}

function cells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split(/(?<!\\)\|/)
    .map((cell) => inlineText(cell.replace(/\\\|/g, "|").trim()));
}

/** A line-based reading of a note, enough for the report. Anything unrecognised is paragraph text. */
export function noteToBlocks(markdown: string): NoteBlock[] {
  const lines = splitFrontmatter(markdown).body.split(/\r?\n/);
  const blocks: NoteBlock[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: "p", text: inlineText(paragraph.join("\n")) });
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const fence = FENCE.exec(line);
    if (fence) {
      flush();
      const marker = fence[1];
      const lang = fence[2].toLowerCase();
      const body: string[] = [];
      i += 1;
      while (i < lines.length && !new RegExp(`^\\s{0,3}${marker[0]}{${marker.length},}\\s*$`).test(lines[i])) body.push(lines[i++]);
      const text = body.join("\n");
      blocks.push(DIAGRAM_FENCES[lang] ? { kind: "diagram", type: DIAGRAM_FENCES[lang], source: text } : { kind: "code", lang, text });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    if (RULE.test(line)) {
      flush();
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: "h4", text: inlineText(heading[1]) });
      continue;
    }
    if (EMBED_LINE.test(line)) {
      flush();
      for (const match of line.matchAll(EMBED)) blocks.push({ kind: "embed", ...embedOf(match as unknown as RegExpExecArray) });
      continue;
    }
    if (line.includes("|") && i + 1 < lines.length && TABLE_DIVIDER.test(lines[i + 1])) {
      flush();
      const head = cells(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) rows.push(cells(lines[i++]));
      i -= 1;
      blocks.push({ kind: "table", head, rows });
      continue;
    }
    if (QUOTE.test(line)) {
      flush();
      const quoted: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i])) quoted.push(QUOTE.exec(lines[i++])![1]);
      i -= 1;
      if (quoted[0]) quoted[0] = quoted[0].replace(/^\[![^\]]+\][+-]?\s*/, "");
      blocks.push({ kind: "p", text: inlineText(quoted.filter((part, index) => index > 0 || part).join("\n")), muted: true });
      continue;
    }
    const item = LIST.exec(line);
    if (item) {
      flush();
      const ordered = /\d/.test(item[2]);
      const items: string[] = [];
      while (i < lines.length && LIST.test(lines[i])) {
        const text = LIST.exec(lines[i++])![3];
        const task = /^\[( |x|X)\]\s+(.*)$/.exec(text);
        items.push(task ? `${task[1] === " " ? "☐" : "☑"} ${inlineText(task[2])}` : inlineText(text));
      }
      i -= 1;
      blocks.push({ kind: "list", items, ordered });
      continue;
    }
    paragraph.push(line.trim());
  }
  flush();
  return blocks;
}
```

- [ ] **Step 4: Run the test**

Run: `npx vitest run tests/domain/note-markdown.test.ts`
Expected: PASS. If one inline case differs, fix the regex, not the test, unless the test contradicts spec §5.3.

- [ ] **Step 5: Commit**

```bash
npm run typecheck && npm test
git add src/domain/note-markdown.ts tests/domain/note-markdown.test.ts
git commit -m "feat: convert note Markdown to report blocks

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 6: Notes section in the report

**Files:**
- Modify: `src/domain/report.ts`, `src/services/report-export.ts`
- Create: `src/services/note-report.ts`
- Test: `tests/domain/report.test.ts`, `tests/services/report-export.test.ts`, `tests/services/note-report.test.ts`

**Interfaces:**
- Consumes: `noteToBlocks`, `NoteBlock` (Task 5); `ProjectStore.reportNotes` (Task 2).
- Produces (used by Tasks 7, 9):
  - `report.ts`: `export type ReportBlock` (the existing `Block` union, renamed and exported) with new members `{ kind: "h4"; text: string }`, `list` gains `ordered?: boolean`, `{ kind: "picture"; alt: string; url: string | null; placeholder: string }`, `{ kind: "note-embed"; link: string }`
  - `export interface ReportNote { title: string; missing: boolean; embed: string | null; blocks: ReportBlock[] }`
  - `buildReport(format, summary, data, diagrams, generatedAt = new Date(), notes: ReportNote[] = [])`
  - `note-report.ts`: `placeholderFor(name: string): string` (`"Embedded: <name> (not included)"`), `plainNoteBlocks(blocks: NoteBlock[]): ReportBlock[]`

- [ ] **Step 1: Write the failing tests**

`tests/services/note-report.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { noteToBlocks } from "../../src/domain/note-markdown";
import { placeholderFor, plainNoteBlocks } from "../../src/services/note-report";

describe("plainNoteBlocks", () => {
  it("keeps text blocks, shows diagrams as code, and embeds as placeholders", () => {
    expect(plainNoteBlocks(noteToBlocks("# H\n\n- a\n\n```mermaid\nflowchart LR\n```\n\n![[pic.png]]\n"))).toEqual([
      { kind: "h4", text: "H" },
      { kind: "list", items: ["a"], ordered: false },
      { kind: "code", lang: "mermaid", text: "flowchart LR" },
      { kind: "picture", alt: "pic.png", url: null, placeholder: placeholderFor("pic.png") },
    ]);
    expect(placeholderFor("pic.png")).toBe("Embedded: pic.png (not included)");
  });
});
```

In `tests/domain/report.test.ts` add (reuse the file's existing summary/data fixtures, named here `summary` and `data`):

```ts
describe("notes section", () => {
  const notes = [
    { title: "Kickoff", missing: false, embed: "notes/Kickoff", blocks: [{ kind: "h4" as const, text: "Agenda" }, { kind: "list" as const, items: ["one", "two"], ordered: true }, { kind: "picture" as const, alt: "x", url: null, placeholder: "Embedded: x (not included)" }, { kind: "p" as const, text: "<script>alert(1)</script>" }] },
    { title: "Gone", missing: true, embed: null, blocks: [] },
  ];

  it("embeds notes in the Markdown report, after Diagrams", () => {
    const md = buildReport("md", summary, data, [], new Date("2026-11-29T00:00:00Z"), notes);
    expect(md).toContain("## Notes\n\n### Kickoff\n\n![[notes/Kickoff]]\n\n_Missing note: Gone_");
  });

  it("writes converted, escaped note blocks in the HTML report", () => {
    const html = buildReport("html", summary, data, [], new Date("2026-11-29T00:00:00Z"), notes);
    expect(html).toContain("<h2>Notes</h2>");
    expect(html).toContain("<h3>Kickoff</h3><h4>Agenda</h4><ol><li>one</li><li>two</li></ol>");
    expect(html).toContain('<p class="muted">Embedded: x (not included)</p>');
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain('<p class="muted">Missing note: Gone</p>');
  });

  it("omits the section when no notes are in the report", () => {
    expect(buildReport("md", summary, data, [])).not.toContain("## Notes");
  });
});
```

(The HTML test's exact join depends on `toHtml` joining blocks with `"\n"`; if it does, assert each fragment separately instead of the concatenated string.)

In `tests/services/report-export.test.ts`, add a case to the Markdown export test that seeds `P/notes/Kickoff.md` and `P/notes/_index.md` with `report: ["[[Kickoff]]"]`, exports the note, and expects the written report to contain `![[Kickoff]]`; and to the PDF test (with the file's fake BrowserWindow) that the HTML passed to `loadURL` (decode the base64 data URL as that file already does) contains `<h3>Kickoff</h3>`.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/services/note-report.test.ts tests/domain/report.test.ts tests/services/report-export.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement the block model changes in `src/domain/report.ts`**

- Rename `type Block` to `export type ReportBlock` (update every reference in the file) and change its union to:

```ts
export type ReportBlock =
  | { kind: "h1" | "h2" | "h3" | "h4"; text: string }
  | { kind: "p"; text: string; muted?: boolean }
  | { kind: "labeled"; label: string; text: string }
  | { kind: "list"; items: string[]; ordered?: boolean }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "code"; lang: string; text: string }
  | { kind: "image"; alt: string; url: string | null; embed: string | null; lang: string; source: string }
  | { kind: "picture"; alt: string; url: string | null; placeholder: string }
  | { kind: "note-embed"; link: string };

export interface ReportNote {
  title: string;
  missing: boolean;
  /** Link text for the Markdown report's ![[…]] embed. */
  embed: string | null;
  /** Converted note content for the HTML/PDF report. */
  blocks: ReportBlock[];
}
```

- `buildBlocks(summary, data, diagrams, generatedAt, notes: ReportNote[] = [])`: after the Diagrams section append:

```ts
  if (notes.length) {
    blocks.push({ kind: "h2", text: "Notes" });
    for (const note of notes) {
      if (note.missing) {
        blocks.push({ kind: "p", muted: true, text: `Missing note: ${note.title}` });
        continue;
      }
      blocks.push({ kind: "h3", text: note.title });
      if (note.embed !== null) blocks.push({ kind: "note-embed", link: note.embed });
      blocks.push(...note.blocks);
    }
  }
```

- `buildReport(format, summary, data, diagrams, generatedAt = new Date(), notes: ReportNote[] = [])` passes `notes` to `buildBlocks`.
- `toMarkdown`: add cases `"h4"` → `` `#### ${block.text}` ``; `list` → ordered lists as `` `${i + 1}. ${item}` ``; `"picture"` → `` `_${block.placeholder}_` ``; `"note-embed"` → `` `![[${block.link}]]` ``.
- `toHtml`: add `"h4"` to the heading case; `list` → `block.ordered ? <ol>…</ol> : <ul>…</ul>`; `"picture"` → `block.url ? <figure><img src="${escapeHtml(block.url)}" alt="${escapeHtml(block.alt)}"></figure> : <p class="muted">${escapeHtml(block.placeholder)}</p>`; `"note-embed"` → `""`.
- Add `h4 { font-size: 11pt; margin: 12px 0 4px; }` and `ol { margin: 0 0 8px; padding-left: 20px; }` to `STYLES`.

- [ ] **Step 4: Implement `src/services/note-report.ts` and wire report export**

```ts
// src/services/note-report.ts
import type { NoteBlock } from "../domain/note-markdown";
import type { ReportBlock } from "../domain/report";

export function placeholderFor(name: string): string {
  return `Embedded: ${name} (not included)`;
}

/** Note blocks for the report without rendering anything: diagrams as code, embeds as placeholders. */
export function plainNoteBlocks(blocks: NoteBlock[]): ReportBlock[] {
  return blocks.map((block): ReportBlock => {
    switch (block.kind) {
      case "diagram":
        return { kind: "code", lang: block.type, text: block.source };
      case "embed":
        return { kind: "picture", alt: block.name, url: null, placeholder: placeholderFor(block.name) };
      default:
        return block;
    }
  });
}
```

In `src/services/report-export.ts`:

```ts
import { noteToBlocks } from "../domain/note-markdown";
import { buildReport, reportNote, svgToDataUrl, type ReportDiagram, type ReportNote } from "../domain/report";
import { plainNoteBlocks } from "./note-report";

async function reportNotes(store: ProjectStore, from: string, html: boolean): Promise<ReportNote[]> {
  return (await store.reportNotes(from)).map((entry) => ({
    title: entry.title,
    missing: entry.missing,
    embed: html || entry.missing ? null : entry.linktext,
    blocks: html && !entry.missing ? plainNoteBlocks(noteToBlocks(entry.markdown)) : [],
  }));
}
```

- `exportReportNote`: `const notes = await reportNotes(input.store, REPORT_NOTE, false);` and pass `now, notes` to `buildReport`.
- `exportReportPdf`: `const notes = await reportNotes(input.store, REPORT_PDF, true);` and pass `now, notes` to both `buildReport` calls.

- [ ] **Step 5: Run the tests**

Run: `npm run typecheck && npm test`
Expected: PASS. Existing report snapshots must not change (no notes → no section).

- [ ] **Step 6: Commit**

```bash
git add src/domain/report.ts src/services tests
git commit -m "feat: notes section in the architecture report

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

---

## Stage 3 — Pictures in the PDF

### Task 7: Render note diagrams, diagram files, images and Excalidraw

**Files:**
- Modify: `src/services/note-report.ts`, `src/domain/encoding.ts`
- Test: `tests/services/note-report.test.ts`, `tests/domain/encoding.test.ts` (create if absent)

**Interfaces:**
- Consumes: `NoteBlock` (Task 5), `ReportBlock`, `placeholderFor` (Task 6), `svgToDataUrl` (`report.ts`), `diagramTypeForFile` (`domain/diagrams.ts`), `parseSketch` (`domain/sketches.ts`).
- Produces (used by Tasks 8, 9):

```ts
export const IMAGE_MAX_BYTES = 512 * 1024;
export interface NoteFile { path: string; name: string; extension: string; size: number }
export interface NoteRenderContext {
  resolve(target: string, sourcePath: string): NoteFile | null;
  readText(file: NoteFile): Promise<string>;
  readBinary(file: NoteFile): Promise<ArrayBuffer>;
  mermaidSvg(source: string): Promise<string>;
  kroki: { enabled: boolean; svg(type: string, source: string): Promise<string> };
  excalidrawSvg: ((file: NoteFile) => Promise<string>) | null;
  tldrawSvg: ((snapshot: unknown) => Promise<string | null>) | null;
}
export async function renderNoteBlocks(blocks: NoteBlock[], sourcePath: string, ctx: NoteRenderContext): Promise<ReportBlock[]>;
```
- `encoding.ts`: `export function base64Bytes(data: ArrayBuffer): string`.

- [ ] **Step 1: Write the failing tests**

Add to `tests/services/note-report.test.ts`:

```ts
import { vi } from "vitest";
import { IMAGE_MAX_BYTES, renderNoteBlocks, type NoteFile, type NoteRenderContext } from "../../src/services/note-report";

const file = (path: string, size = 10): NoteFile => {
  const name = path.split("/").pop()!;
  const dot = name.indexOf(".");
  return { path, name, extension: dot >= 0 ? name.slice(dot + 1) : "", size };
};

function ctx(overrides: Partial<NoteRenderContext> = {}): NoteRenderContext {
  const files: Record<string, NoteFile> = {
    "context.puml": file("P/diagrams/context.puml"),
    "flow.mmd": file("P/diagrams/flow.mmd"),
    "pic.png": file("P/notes/pic.png"),
    "big.png": file("P/notes/big.png", IMAGE_MAX_BYTES + 1),
    "sketch.tldr": file("P/sketches/sketch.tldr"),
    "draw.excalidraw.md": file("P/sketches/draw.excalidraw.md"),
    "Other": file("P/notes/Other.md"),
  };
  return {
    resolve: (target) => files[target] ?? null,
    readText: async (f) => (f.name === "sketch.tldr" ? '{"document":{}}' : `source of ${f.name}`),
    readBinary: async () => new Uint8Array([137, 80, 78, 71]).buffer,
    mermaidSvg: async (source) => `<svg>${source}</svg>`,
    kroki: { enabled: true, svg: async (type, source) => `<svg>${type}:${source}</svg>` },
    excalidrawSvg: async () => "<svg>excalidraw</svg>",
    tldrawSvg: async () => "<svg>tldraw</svg>",
    ...overrides,
  };
}

const url = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

describe("renderNoteBlocks", () => {
  it("renders diagram fences: Mermaid locally, others through Kroki", async () => {
    const blocks = await renderNoteBlocks(
      [{ kind: "diagram", type: "mermaid", source: "flowchart LR" }, { kind: "diagram", type: "plantuml", source: "@startuml\n@enduml" }],
      "P/notes/N.md",
      ctx(),
    );
    expect(blocks).toEqual([
      { kind: "image", alt: "mermaid diagram", url: url("<svg>flowchart LR</svg>"), embed: null, lang: "mermaid", source: "flowchart LR" },
      { kind: "image", alt: "plantuml diagram", url: url("<svg>plantuml:@startuml\n@enduml</svg>"), embed: null, lang: "plantuml", source: "@startuml\n@enduml" },
    ]);
  });

  it("falls back to source when Kroki is off or rendering fails", async () => {
    const [off] = await renderNoteBlocks([{ kind: "diagram", type: "d2", source: "a -> b" }], "P/notes/N.md", ctx({ kroki: { enabled: false, svg: vi.fn() } }));
    expect(off).toMatchObject({ kind: "image", url: null, source: "a -> b" });
    const [failed] = await renderNoteBlocks([{ kind: "diagram", type: "mermaid", source: "x" }], "P/notes/N.md", ctx({ mermaidSvg: async () => { throw new Error("bad"); } }));
    expect(failed).toMatchObject({ kind: "image", url: null });
  });

  it("renders embedded diagram files by their type", async () => {
    const blocks = await renderNoteBlocks([{ kind: "embed", target: "context.puml", name: "context.puml" }, { kind: "embed", target: "flow.mmd", name: "flow.mmd" }], "P/notes/N.md", ctx());
    expect(blocks[0]).toMatchObject({ kind: "image", lang: "plantuml", url: url("<svg>plantuml:source of context.puml</svg>") });
    expect(blocks[1]).toMatchObject({ kind: "image", lang: "mermaid", url: url("<svg>source of flow.mmd</svg>") });
  });

  it("embeds vault images as data URLs, with a cap", async () => {
    const [pic, big] = await renderNoteBlocks([{ kind: "embed", target: "pic.png", name: "pic.png" }, { kind: "embed", target: "big.png", name: "big.png" }], "P/notes/N.md", ctx());
    expect(pic).toEqual({ kind: "picture", alt: "pic.png", url: "data:image/png;base64,iVBORw==", placeholder: "Embedded: pic.png (not included)" });
    expect(big).toEqual({ kind: "picture", alt: "big.png", url: null, placeholder: "Image too large for the PDF (over 512 KB): big.png" });
  });

  it("renders tldraw and Excalidraw sketches, or placeholders without a renderer", async () => {
    const embeds = [{ kind: "embed" as const, target: "sketch.tldr", name: "sketch.tldr" }, { kind: "embed" as const, target: "draw.excalidraw.md", name: "draw.excalidraw.md" }];
    expect((await renderNoteBlocks(embeds, "P/notes/N.md", ctx())).map((b) => b.kind === "picture" && b.url)).toEqual([url("<svg>tldraw</svg>"), url("<svg>excalidraw</svg>")]);
    expect((await renderNoteBlocks(embeds, "P/notes/N.md", ctx({ tldrawSvg: null, excalidrawSvg: null }))).map((b) => b.kind === "picture" && b.url)).toEqual([null, null]);
  });

  it("does not include embedded notes, remote images, or unknown targets", async () => {
    const blocks = await renderNoteBlocks(
      [
        { kind: "embed", target: "Other", name: "Other" },
        { kind: "embed", target: "https://example.com/x.png", name: "x" },
        { kind: "embed", target: "missing.png", name: "missing.png" },
      ],
      "P/notes/N.md",
      ctx(),
    );
    expect(blocks.map((b) => b.kind === "picture" && b.url)).toEqual([null, null, null]);
    expect(blocks.map((b) => b.kind === "picture" && b.placeholder)).toEqual([
      "Embedded: Other (not included)", "Embedded: x (not included)", "Embedded: missing.png (not included)",
    ]);
  });
});
```

`tests/domain/encoding.test.ts` (add to it if it exists):

```ts
import { describe, expect, it } from "vitest";
import { base64Bytes } from "../../src/domain/encoding";

describe("base64Bytes", () => {
  it("encodes binary data", () => {
    expect(base64Bytes(new Uint8Array([137, 80, 78, 71]).buffer)).toBe("iVBORw==");
    expect(base64Bytes(new Uint8Array(70000).fill(65).buffer)).toBe(Buffer.from(new Uint8Array(70000).fill(65)).toString("base64"));
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/services/note-report.test.ts tests/domain/encoding.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement**

`src/domain/encoding.ts`:

```ts
/** Base64 of raw bytes, in chunks so large images don't overflow the argument list. */
export function base64Bytes(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
```

Append to `src/services/note-report.ts`:

```ts
import { base64Bytes } from "../domain/encoding";
import { diagramTypeForFile } from "../domain/diagrams";
import { svgToDataUrl } from "../domain/report";
import { parseSketch } from "../domain/sketches";

export const IMAGE_MAX_BYTES = 512 * 1024;

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
};

export interface NoteFile {
  path: string;
  name: string;
  /** Everything after the first dot of the name, e.g. "png" or "excalidraw.md". */
  extension: string;
  size: number;
}

export interface NoteRenderContext {
  resolve(target: string, sourcePath: string): NoteFile | null;
  readText(file: NoteFile): Promise<string>;
  readBinary(file: NoteFile): Promise<ArrayBuffer>;
  mermaidSvg(source: string): Promise<string>;
  kroki: { enabled: boolean; svg(type: string, source: string): Promise<string> };
  excalidrawSvg: ((file: NoteFile) => Promise<string>) | null;
  tldrawSvg: ((snapshot: unknown) => Promise<string | null>) | null;
}

async function diagramBlock(type: string, source: string, ctx: NoteRenderContext): Promise<ReportBlock> {
  let url: string | null = null;
  try {
    if (type === "mermaid") url = svgToDataUrl(await ctx.mermaidSvg(source));
    else if (ctx.kroki.enabled) url = svgToDataUrl(await ctx.kroki.svg(type, source));
  } catch {
    url = null;
  }
  return { kind: "image", alt: `${type} diagram`, url, embed: null, lang: type, source };
}

function picture(name: string, url: string | null, placeholder = placeholderFor(name)): ReportBlock {
  return { kind: "picture", alt: name, url, placeholder };
}

async function embedBlock(target: string, name: string, sourcePath: string, ctx: NoteRenderContext): Promise<ReportBlock> {
  if (/^[a-z][a-z0-9+.-]*:/i.test(target)) return picture(name, null);
  const file = ctx.resolve(target, sourcePath);
  if (!file) return picture(name, null);
  const lower = file.name.toLowerCase();
  try {
    if (lower.endsWith(".excalidraw.md") || lower.endsWith(".excalidraw")) {
      if (ctx.excalidrawSvg) return picture(name, svgToDataUrl(await ctx.excalidrawSvg(file)));
      if (lower.endsWith(".excalidraw") && ctx.kroki.enabled) return picture(name, svgToDataUrl(await ctx.kroki.svg("excalidraw", await ctx.readText(file))));
      return picture(name, null);
    }
    const diagramType = diagramTypeForFile(file.name);
    if (diagramType) return diagramBlock(diagramType, await ctx.readText(file), ctx);
    if (lower.endsWith(".tldr")) {
      if (!ctx.tldrawSvg) return picture(name, null);
      const svg = await ctx.tldrawSvg(parseSketch(await ctx.readText(file)).snapshot);
      return picture(name, svg ? svgToDataUrl(svg) : null);
    }
    const mime = IMAGE_TYPES[lower.slice(lower.lastIndexOf(".") + 1)];
    if (mime) {
      if (file.size > IMAGE_MAX_BYTES) return picture(name, null, `Image too large for the PDF (over 512 KB): ${name}`);
      return picture(name, `data:${mime};base64,${base64Bytes(await ctx.readBinary(file))}`);
    }
  } catch {
    return picture(name, null);
  }
  return picture(name, null);
}

/** Note blocks for the PDF, with diagrams, diagram files, sketches and vault images rendered. */
export async function renderNoteBlocks(blocks: NoteBlock[], sourcePath: string, ctx: NoteRenderContext): Promise<ReportBlock[]> {
  const out: ReportBlock[] = [];
  for (const block of blocks) {
    if (block.kind === "diagram") out.push(await diagramBlock(block.type, block.source, ctx));
    else if (block.kind === "embed") out.push(await embedBlock(block.target, block.name, sourcePath, ctx));
    else out.push(block);
  }
  return out;
}
```

`.excalidraw` is listed in `DIAGRAM_TYPE_EXTENSIONS`, which is why the Excalidraw check runs before `diagramTypeForFile`. Check `diagramTypeForFile("flow.mmd")` returns `"mermaid"` (it does, via `DIAGRAM_TYPE_EXTENSIONS`).

- [ ] **Step 4: Run the tests**

Run: `npm run typecheck && npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/services/note-report.ts src/domain/encoding.ts tests
git commit -m "feat: render note diagrams, files and images for the PDF

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 8: Hidden tldraw export and wiring the renderers into the PDF export

**Files:**
- Modify: `src/ui/sketches/react/mountSketch.tsx` (add `whenReady`), `src/services/report-export.ts`, `src/ui/report/export-report.ts`, `styles.css`
- Create: `src/ui/sketches/react/render-sketch-svg.ts`
- Test: `tests/ui/sketches/render-sketch-svg.test.ts`, `tests/services/report-export.test.ts`, `tests/ui/report/*` (whichever covers `openExportReport`)

**Interfaces:**
- Consumes: `renderNoteBlocks`, `NoteRenderContext`, `NoteFile` (Task 7); `excalidrawApi` (`src/services/excalidraw.ts`); `mermaidSvg`; `KrokiClient`.
- Produces:
  - `SketchIsland.whenReady(): Promise<void>`
  - `renderSketchSvg(snapshot: unknown, timeoutMs = 10_000): Promise<string | null>` (serialized)
  - `exportReportPdf(input: ReportInput & { BrowserWindow: BrowserWindowCtor; app: App; tldrawSvg?: ((snapshot: unknown) => Promise<string | null>) | null })`

- [ ] **Step 1: Write the failing tests**

```ts
// tests/ui/sketches/render-sketch-svg.test.ts
// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const island = { whenReady: vi.fn(), exportSvg: vi.fn(), unmount: vi.fn(), update: vi.fn(), exportPng: vi.fn() };
let loadError = false;
vi.mock("../../../src/ui/sketches/react/mountSketch", () => ({
  mountSketch: (_el: HTMLElement, props: { onLoadError(): void }) => {
    if (loadError) props.onLoadError();
    return island;
  },
}));

import { renderSketchSvg } from "../../../src/ui/sketches/react/render-sketch-svg";

beforeEach(() => {
  loadError = false;
  island.whenReady.mockReset().mockResolvedValue(undefined);
  island.exportSvg.mockReset().mockResolvedValue("<svg/>");
  island.unmount.mockReset();
  document.body.innerHTML = "";
});

describe("renderSketchSvg", () => {
  it("mounts off-screen, exports, and tears down", async () => {
    expect(await renderSketchSvg({ document: {} })).toBe("<svg/>");
    expect(island.unmount).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".ac-offscreen-sketch")).toBeNull();
  });

  it("returns null on a load error or an empty canvas, still tearing down", async () => {
    loadError = true;
    expect(await renderSketchSvg({})).toBeNull();
    loadError = false;
    island.exportSvg.mockResolvedValue(null);
    expect(await renderSketchSvg({})).toBeNull();
    expect(island.unmount).toHaveBeenCalledTimes(2);
  });

  it("times out when the editor never becomes ready", async () => {
    island.whenReady.mockReturnValue(new Promise(() => {}));
    expect(await renderSketchSvg({}, 20)).toBeNull();
    expect(island.unmount).toHaveBeenCalledTimes(1);
    expect(document.querySelector(".ac-offscreen-sketch")).toBeNull();
  });

  it("runs exports one at a time", async () => {
    let active = 0;
    let peak = 0;
    island.exportSvg.mockImplementation(async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active -= 1;
      return "<svg/>";
    });
    await Promise.all([renderSketchSvg({}), renderSketchSvg({}), renderSketchSvg({})]);
    expect(peak).toBe(1);
  });
});
```

In `tests/services/report-export.test.ts`, extend the PDF case: seed `P/notes/Kickoff.md` containing ` ```mermaid\nflowchart LR\n``` ` and `![[s.tldr]]`, seed `P/sketches/s.tldr` with `{}`, put Kickoff in the report, call `exportReportPdf({ ..., app: env.app, tldrawSvg: async () => "<svg>t</svg>" })`, and assert the loaded HTML contains two `<img src="data:image/svg+xml;base64,` occurrences inside the Notes section. (Mermaid in tests is the stand-in `mermaidStub`, which returns `<svg data-id=…>`.)

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run tests/ui/sketches/render-sketch-svg.test.ts tests/services/report-export.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `whenReady` and the hidden export**

In `src/ui/sketches/react/mountSketch.tsx`: add `whenReady(): Promise<void>;` to `SketchIsland`. In `mountSketch`, before `root.render`, add:

```ts
  let markReady: () => void = () => {};
  const ready = new Promise<void>((resolve) => (markReady = resolve));
```

change the `onReady` prop to `onReady={(next) => { editor = next; markReady(); }}`, and add `whenReady: () => ready,` to the returned object.

```ts
// src/ui/sketches/react/render-sketch-svg.ts
import { mountSketch, type SketchIsland } from "./mountSketch";

let queue: Promise<unknown> = Promise.resolve();

/**
 * Exports a sketch snapshot as SVG by mounting tldraw off-screen (spec §5.4). One export at a time; the editor
 * and its container are always removed, also on errors and timeouts.
 */
export function renderSketchSvg(snapshot: unknown, timeoutMs = 10_000): Promise<string | null> {
  const run = queue.then(() => renderOnce(snapshot, timeoutMs));
  queue = run.catch(() => undefined);
  return run;
}

async function renderOnce(snapshot: unknown, timeoutMs: number): Promise<string | null> {
  const host = document.body.createDiv({ cls: "ac-offscreen-sketch" });
  let island: SketchIsland | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    let failed = false;
    island = mountSketch(host, { snapshot, colorScheme: "light", onChange: () => {}, onLoadError: () => (failed = true) });
    const timedOut = new Promise<"timeout">((resolve) => (timer = setTimeout(() => resolve("timeout"), timeoutMs)));
    if ((await Promise.race([island.whenReady().then(() => "ready" as const), timedOut])) === "timeout") return null;
    await Promise.resolve();
    if (failed) return null;
    return await island.exportSvg();
  } catch {
    return null;
  } finally {
    if (timer !== null) clearTimeout(timer);
    island?.unmount();
    host.remove();
  }
}
```

`createDiv` is Obsidian's DOM helper; the test stand-in installs it (`installObsidianDomHelpers`). If a jsdom test fails on `createDiv`, use `const host = document.createElement("div"); host.className = "ac-offscreen-sketch"; document.body.appendChild(host);`.

`styles.css`: `.ac-offscreen-sketch { position: fixed; left: -10000px; top: 0; width: 800px; height: 600px; pointer-events: none; }`

- [ ] **Step 4: Wire the renderers into the PDF export**

`src/services/report-export.ts`:

```ts
import type { App, TFile } from "obsidian";
import { excalidrawApi } from "./excalidraw";
import { renderNoteBlocks, type NoteFile, type NoteRenderContext } from "./note-report";

function noteFile(file: TFile): NoteFile {
  const dot = file.name.indexOf(".");
  return { path: file.path, name: file.name, extension: dot >= 0 ? file.name.slice(dot + 1) : "", size: file.stat.size };
}

function renderContext(app: App, kroki: KrokiClient, tldrawSvg: ((snapshot: unknown) => Promise<string | null>) | null): NoteRenderContext {
  const fileAt = (path: string) => app.vault.getFileByPath(path);
  const excalidraw = excalidrawApi(app);
  return {
    resolve(target, sourcePath) {
      const file = app.metadataCache.getFirstLinkpathDest(target, sourcePath);
      return file ? noteFile(file) : null;
    },
    readText: async (file) => app.vault.cachedRead(fileAt(file.path)!),
    readBinary: async (file) => app.vault.readBinary(fileAt(file.path)!),
    mermaidSvg,
    kroki,
    excalidrawSvg: excalidraw?.canExport ? async (file) => excalidraw.exportSvg(fileAt(file.path)!) : null,
    tldrawSvg,
  };
}
```

Change `exportReportPdf`'s input type to `ReportInput & { BrowserWindow: BrowserWindowCtor; app: App; tldrawSvg?: ((snapshot: unknown) => Promise<string | null>) | null }` and build the notes with:

```ts
  const ctx = renderContext(input.app, input.kroki, input.tldrawSvg ?? null);
  const notes: ReportNote[] = [];
  for (const entry of await input.store.reportNotes(REPORT_PDF)) {
    notes.push({
      title: entry.title,
      missing: entry.missing,
      embed: null,
      blocks: entry.missing || !entry.path ? [] : await renderNoteBlocks(noteToBlocks(entry.markdown), entry.path, ctx),
    });
  }
```

(`readText`/`readBinary` only receive files that `resolve` returned, so the non-null assertions hold; if the file vanished in between, the `try` in `embedBlock` turns the error into a placeholder.)

`src/ui/report/export-report.ts`: import `renderSketchSvg` from `../sketches/react/render-sketch-svg` and pass `app, tldrawSvg: renderSketchSvg` into `exportReportPdf({ ...input, store, BrowserWindow, app, tldrawSvg: renderSketchSvg })`. Update its test to expect those fields if it asserts the call.

- [ ] **Step 5: Run the tests and the bundle guard**

Run: `npm run typecheck && npm test && npm run build`
Expected: PASS, and `bundle guard: ok` (React/tldraw stay under `src/ui/sketches/react/`).

- [ ] **Step 6: Commit**

```bash
git add src/ui/sketches/react src/services/report-export.ts src/ui/report/export-report.ts styles.css tests
git commit -m "feat: render sketches and note pictures in the PDF report

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 9: Staged size budget for the PDF

**Files:**
- Modify: `src/services/report-export.ts`
- Test: `tests/services/report-export.test.ts`

**Interfaces:**
- Consumes: `ReportNote`, `ReportDiagram`, `buildReport`, `pdfDataUrl`, `PDF_MAX_URL_CHARS`, `PDF_TOO_LARGE`.
- Produces: `export function budgetStages(notes: ReportNote[], diagrams: ReportDiagram[]): { notes: ReportNote[]; diagrams: ReportDiagram[] }[]` (cumulative: as-is; note pictures dropped; note diagrams dropped; module diagrams dropped).

- [ ] **Step 1: Write the failing tests**

```ts
import { budgetStages } from "../../src/services/report-export";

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
```

And an integration case: seed a Mermaid diagram in `P/diagrams/flow.mmd`, and a report note containing `![[s.tldr]]` with `P/sketches/s.tldr` seeded as `{}`. Call `exportReportPdf` with the file's fake `BrowserWindow` and `tldrawSvg: async () => "<svg>" + "x".repeat(2_100_000) + "</svg>"`. Expect the export to succeed, the loaded HTML to contain `Embedded: s.tldr (not included)`, and still to contain the module diagram's `<img src="data:image/svg+xml;base64,`.

- [ ] **Step 2: Run to verify it fails**

Run: `npx vitest run tests/services/report-export.test.ts`
Expected: FAIL — `budgetStages` not exported.

- [ ] **Step 3: Implement**

```ts
export function budgetStages(notes: ReportNote[], diagrams: ReportDiagram[]): { notes: ReportNote[]; diagrams: ReportDiagram[] }[] {
  const mapBlocks = (list: ReportNote[], kind: "picture" | "image") =>
    list.map((n) => ({ ...n, blocks: n.blocks.map((b) => (b.kind === kind ? { ...b, url: null } : b)) }));
  const noPictures = mapBlocks(notes, "picture");
  const noNoteDiagrams = mapBlocks(noPictures, "image");
  return [
    { notes, diagrams },
    { notes: noPictures, diagrams },
    { notes: noNoteDiagrams, diagrams },
    { notes: noNoteDiagrams, diagrams: diagrams.map((entry) => ({ ...entry, imageUrl: null })) },
  ];
}
```

Replace the two-step size check at the end of `exportReportPdf` with:

```ts
  const summary = summarize(input.store.root, input.snapshot);
  for (const stage of budgetStages(notes, entries)) {
    const html = buildReport("html", summary, input.snapshot, stage.diagrams, now, stage.notes);
    if (pdfDataUrl(html).length <= PDF_MAX_URL_CHARS) return input.store.writeExport(REPORT_PDF, await htmlToPdf(html, input.BrowserWindow));
  }
  throw new Error(PDF_TOO_LARGE);
```

- [ ] **Step 4: Run the tests**

Run: `npm run typecheck && npm test`
Expected: PASS, including the existing "too large" tests.

- [ ] **Step 5: Commit**

```bash
git add src/services/report-export.ts tests/services/report-export.test.ts
git commit -m "feat: trim the PDF report in stages to fit its size limit

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 10: Security and testing docs

**Files:**
- Modify: `docs/security/threat-model.md`, `README.md`
- Create: `docs/testing/notes-manual-checks.md`

- [ ] **Step 1: Update the threat model**

Read `docs/security/threat-model.md` §6 (controls inventory) and add a control, numbered after the highest existing one (C-16 today, so C-17), titled **C-17 Project notes** with these points, each naming its file:
- Previews render note content (project and linked notes) only through `MarkdownRenderer.render` (`src/ui/notes/NotePreview.svelte`); no `innerHTML` or `{@html}` (relates to E-1).
- Report conversion of note Markdown goes through the escaped block model (`src/domain/note-markdown.ts`, `src/domain/report.ts`, extends C-14); raw HTML is escaped text.
- Vault images are read only from the vault, capped at 512 KB each, and embedded as `data:` URLs under the PDF window's CSP (`src/services/note-report.ts`, C-13).
- The hidden tldraw export (`src/ui/sketches/react/render-sketch-svg.ts`) uses the same network-free tldraw (C-15) and always unmounts.
- Report export is a new caller of the Excalidraw adapter's `exportSvg` (C-16); no new plugin API.
- The plugin writes only inside the project folder; linked notes are read-only. The index is written only through `processFrontMatter`.
Also add the new files to §2 (system overview) wherever it lists modules, and bump the document's status line to mention project notes.

- [ ] **Step 2: Write the manual checks**

```markdown
# Project notes: manual checks

Run these in a real vault after `./scripts/install.sh <vault>`.

1. **New note.** Notes → New note → "Platform sync", Meeting. The note appears under "In this project" with Agenda, Notes, Decisions, Actions, and opens in the preview.
2. **Preview fidelity.** Add a callout, a Mermaid block, a wikilink and an embedded image to the note. The preview shows them as reading view does; clicking the wikilink opens its target.
3. **Live preview.** Edit the note in its own tab; the preview updates.
4. **Link existing note.** Link a note from another folder. It appears under "Linked from the vault"; its file is unchanged.
5. **Rename tracking.** With Settings → Files and links → "Automatically update internal links" on, rename the linked note. It stays linked. Turn the setting off and rename again: it shows as Missing, and Remove clears it.
6. **Report (Markdown).** Mark two notes "Include in report" and export the report as a note. The Notes section embeds both, live.
7. **Report (PDF).** In one included note, add: a Mermaid block, a PlantUML block (with Kroki on), `![[<a diagram file>]]`, `![[<a .tldr sketch>]]`, `![[<an Excalidraw drawing>]]` (with the Excalidraw plugin), a PNG under 512 KB, a PNG over 512 KB, and `![[Another note]]`. Export as PDF: the first six render as pictures; the large PNG and the embedded note show placeholders.
8. **Size limit.** Include several large sketches; the PDF still exports, with sketches replaced by placeholders before diagrams lose their pictures.
9. **Delete and unlink.** Delete a project note (it goes to the trash per Obsidian's setting) and unlink a linked note (its file stays).
```

- [ ] **Step 3: README report section**

In `README.md`, extend the **Report** bullet: `Notes marked "Include in report" appear in a Notes section: embedded live in the Markdown report; in the PDF, converted to text with their Mermaid and other diagram blocks, embedded diagram files, sketches, Excalidraw drawings and vault images (up to 512 KB) rendered as pictures.`

- [ ] **Step 4: Commit**

```bash
git add docs/security/threat-model.md docs/testing/notes-manual-checks.md README.md
git commit -m "docs: project notes in the threat model, manual checks and README

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

### Task 11: Version bump

- [ ] **Step 1: Bump and commit**

```bash
npm version minor --no-git-tag-version
node version-bump.mjs
npm install
npm run typecheck && npm test
git add package.json package-lock.json manifest.json versions.json
git commit -m "chore: update version to 0.18.0

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
```

Expected: `package.json` and `manifest.json` at 0.18.0; `versions.json` changes only if `minAppVersion` is new.
