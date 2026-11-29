import { normalizePath, parseYaml, stringifyYaml, type App, type TAbstractFile, type TFile } from "obsidian";
import { ADR_STATUSES, adrFileName, applySupersede, nextAdrId, parseAdr, serializeAdr, today } from "../domain/adr";
import { styleById } from "../domain/catalog";
import { removeById, replaceById } from "../domain/collections";
import {
  diagramFileName,
  diagramTitle,
  diagramTypeForFile,
  isDiagramType,
  isValidDiagramFileName,
  withTrailingNewline,
  type DiagramDoc,
  type DiagramInfo,
} from "../domain/diagrams";
import { errorText } from "../domain/errors";
import {
  EXCALIDRAW_EXTENSIONS,
  isAnySketchName,
  isValidSketchFileName,
  parseSketch,
  sketchEngine,
  sketchFileName,
  sketchTitle,
  type SketchDoc,
  type SketchInfo,
} from "../domain/sketches";
import {
  isRecord,
  normalizeArchitecture,
  normalizeMeta,
  normalizeQuality,
  normalizeRequirements,
  normalizeRisks,
} from "../domain/normalize";
import { blankRequirement } from "../domain/requirements";
import { blankRisk } from "../domain/risks";
import { slugify } from "../domain/slug";
import {
  SCHEMA_VERSION,
  type Adr,
  type ArchitectureDoc,
  type ArchitectureRisk,
  type BuildingBlock,
  type ProjectMeta,
  type ProjectSnapshot,
  type QualityDoc,
  type QualityItem,
  type Requirement,
  type RequirementsDoc,
  type RisksDoc,
  type TradeoffNote,
} from "../domain/types";
import {
  DIAGRAM_EXTENSIONS,
  PROJECT_FILES,
  PROJECT_FOLDERS,
  SKETCH_EXTENSION,
  assertProjectRoot,
  decisionPath,
  projectPath,
} from "./paths";

export interface StoreProblem {
  file: string;
  message: string;
}

export const NOT_A_PROJECT = "This folder is not an Architect Companion project";
const GONE = "That decision no longer exists";
const DIAGRAM_INVALID = "Diagram file name is not valid";
const DIAGRAM_GONE = "That diagram no longer exists";
const SKETCH_INVALID = "Sketch file name is not valid";
const SKETCH_GONE = "That sketch no longer exists";
const EXPORT_PATTERNS = [/^diagrams\/exports\/[^/\\]+$/, /^report-assets\/[^/\\]+$/, /^sketches\/exports\/[^/\\]+$/];
const EXPORT_FILES = new Set(["Architecture report.md", "Architecture report.pdf"]);

function isAllowedExport(relative: string): boolean {
  const name = relative.slice(relative.lastIndexOf("/") + 1);
  if (!name || name.startsWith(".")) return false;
  return EXPORT_FILES.has(relative) || EXPORT_PATTERNS.some((pattern) => pattern.test(relative));
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function cannotSave(relative: string): string {
  return `${relative} could not be read; fix or remove it before saving`;
}

/** The list-valued keys of each item file. Saving rewrites them, so they must load without losing entries. */
const COLLECTIONS: Record<string, string[]> = {
  [PROJECT_FILES.architecture]: ["blocks"],
  [PROJECT_FILES.quality]: ["items", "tradeoffs"],
  [PROJECT_FILES.requirements]: ["items"],
  [PROJECT_FILES.risks]: ["items"],
};

/**
 * Why saving `normalized` back over `parsed` would lose data, or null when it wouldn't:
 * the root isn't an object, a collection isn't a list, or the normalizer dropped entries (e.g. ones with no id).
 */
function shapeProblem(relative: string, parsed: unknown, normalized: unknown): string | null {
  const keys = COLLECTIONS[relative];
  if (!keys) return null;
  if (!isRecord(parsed)) return "expected a JSON object";
  const doc = normalized as Record<string, unknown[]>;
  for (const key of keys) {
    const raw = parsed[key];
    if (raw === undefined) continue;
    if (!Array.isArray(raw)) return `"${key}" is not a list`;
    const dropped = raw.length - doc[key].length;
    if (dropped > 0) return `${dropped} ${dropped === 1 ? "entry" : "entries"} in "${key}" could not be loaded (missing an id?)`;
  }
  return null;
}

/** `id` if no item in `items` has it, otherwise the same prefix with the next free number (blankRequirement/blankRisk rule). */
function freeId<T extends { id: string }>(id: string, items: T[], next: (items: T[]) => string): string {
  if (!items.some((existing) => existing.id === id)) return id;
  const number = next(items).split("-")[1];
  return `${id.split("-")[0]}-${number}`;
}

async function ensureFolder(app: App, path: string): Promise<void> {
  if (app.vault.getFolderByPath(path)) return;
  try {
    await app.vault.createFolder(path);
  } catch (error) {
    if (!app.vault.getFolderByPath(path)) throw error;
  }
}

/** Reads and writes one project folder through the vault API (the app's project-store.ts). */
export class ProjectStore {
  readonly root: string;
  private readonly problemMap = new Map<string, string>();
  private readonly unreadable = new Set<string>();
  private queue: Promise<unknown> = Promise.resolve();

  private constructor(private readonly app: App, root: string) {
    this.root = assertProjectRoot(root);
  }

  static async open(app: App, root: string): Promise<ProjectStore> {
    const store = new ProjectStore(app, root);
    if (!store.file(PROJECT_FILES.meta)) throw new Error(NOT_A_PROJECT);
    await store.readMeta();
    return store;
  }

  static async create(app: App, parentPath: string, name: string, description: string): Promise<ProjectStore> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Project name is required");
    const parent = normalizePath(parentPath || "/");
    const root = parent === "/" ? slugify(trimmed) : `${parent}/${slugify(trimmed)}`;
    if (app.vault.getAbstractFileByPath(root)) {
      throw new Error("A folder with that name already exists in the chosen location");
    }
    const store = new ProjectStore(app, root);
    await ensureFolder(app, store.root);
    await store.writeScaffold(trimmed, description);
    return store;
  }

  static async initialize(app: App, folderPath: string, name: string, description: string): Promise<ProjectStore> {
    const store = new ProjectStore(app, folderPath);
    if (!app.vault.getFolderByPath(store.root)) throw new Error("Choose a folder");
    if (store.file(PROJECT_FILES.meta)) throw new Error("This folder is already an Architect Companion project");
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Project name is required");
    await store.writeScaffold(trimmed, description);
    return store;
  }

  problems(): StoreProblem[] {
    return [...this.problemMap.entries()].map(([file, message]) => ({ file, message }));
  }

  async readMeta(): Promise<ProjectMeta> {
    const file = this.file(PROJECT_FILES.meta);
    if (!file) throw new Error(NOT_A_PROJECT);
    let value: unknown;
    try {
      value = JSON.parse(await this.app.vault.cachedRead(file));
      this.unreadable.delete(PROJECT_FILES.meta);
    } catch {
      this.unreadable.add(PROJECT_FILES.meta);
      throw new Error(`${PROJECT_FILES.meta} could not be read`);
    }
    return normalizeMeta(value, this.root);
  }

  async loadAll(): Promise<ProjectSnapshot> {
    const meta = await this.readMeta();
    const [architecture, quality, requirements, risks, adrs] = await Promise.all([
      this.readJson(PROJECT_FILES.architecture, normalizeArchitecture),
      this.readJson(PROJECT_FILES.quality, normalizeQuality),
      this.readJson(PROJECT_FILES.requirements, normalizeRequirements),
      this.readJson(PROJECT_FILES.risks, normalizeRisks),
      this.listAdrs(),
    ]);
    return {
      meta,
      architecture,
      quality,
      requirements,
      risks,
      adrs,
      diagramCount: this.list("diagrams", DIAGRAM_EXTENSIONS).length,
      sketchCount: this.list("sketches", [SKETCH_EXTENSION]).length,
    };
  }

  async listAdrs(): Promise<Adr[]> {
    for (const key of [...this.problemMap.keys()]) {
      if (key.startsWith("decisions/")) this.problemMap.delete(key);
    }
    const files = this.list("decisions", [".md"]);
    const adrs = await Promise.all(
      files.map(async (file) => {
        const { adr, problem } = parseAdr(file.name, await this.app.vault.cachedRead(file), parseYaml);
        if (problem) this.problemMap.set(`decisions/${file.name}`, problem);
        return adr;
      }),
    );
    return adrs.sort((a, b) => b.id.localeCompare(a.id));
  }

  async readAdr(fileName: string): Promise<Adr> {
    const file = this.app.vault.getFileByPath(decisionPath(this.root, fileName));
    if (!file) throw new Error(GONE);
    return parseAdr(fileName, await this.app.vault.cachedRead(file), parseYaml).adr;
  }

  /** Runs mutating operations one at a time, so overlapping saves can't race (e.g. both picking the same ADR number). */
  private serialize<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => undefined);
    return next;
  }

  saveAdr(input: Adr): Promise<Adr> {
    return this.serialize(() => this.doSaveAdr(input));
  }

  deleteAdr(fileName: string): Promise<void> {
    return this.serialize(() => this.doDeleteAdr(fileName));
  }

  updateMeta(name: string, description: string): Promise<ProjectMeta> {
    return this.serialize(() => this.doUpdateMeta(name, description));
  }

  private async doSaveAdr(input: Adr): Promise<Adr> {
    const title = input.title.trim();
    if (!title) throw new Error("Decision title is required");
    const existing = await this.listAdrs();
    let fileName = input.fileName;
    let id = input.id;
    if (!fileName) {
      id = nextAdrId(existing);
      fileName = adrFileName(id, title);
      if (this.app.vault.getAbstractFileByPath(decisionPath(this.root, fileName))) {
        throw new Error("A decision with that file name already exists");
      }
    }
    decisionPath(this.root, fileName);
    const adr: Adr = {
      ...input,
      fileName,
      id: id || fileName.slice(0, 4),
      title,
      status: ADR_STATUSES.includes(input.status) ? input.status : "proposed",
      date: input.date || today(),
      tags: input.tags.map((tag) => tag.trim()).filter(Boolean),
    };
    const text = serializeAdr(adr, stringifyYaml);
    await this.writeText(`decisions/${fileName}`, text);
    const superseded = applySupersede(adr, existing);
    // Never rewrite a decision whose frontmatter could not be parsed: that would discard it.
    if (superseded && !this.problemMap.has(`decisions/${superseded.fileName}`)) {
      await this.writeText(`decisions/${superseded.fileName}`, serializeAdr(superseded, stringifyYaml));
    }
    await this.touchMeta();
    return parseAdr(fileName, text, parseYaml).adr;
  }

  private async doDeleteAdr(fileName: string): Promise<void> {
    const file = this.app.vault.getFileByPath(decisionPath(this.root, fileName));
    if (!file) throw new Error(GONE);
    await this.app.fileManager.trashFile(file);
    await this.touchMeta();
  }

  private async doUpdateMeta(name: string, description: string): Promise<ProjectMeta> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Project name is required");
    const current = await this.readMeta();
    const next: ProjectMeta = { ...current, name: trimmed, description: description.trim(), updated: new Date().toISOString() };
    await this.writeJson(PROJECT_FILES.meta, next);
    return next;
  }

  listDiagrams(): DiagramInfo[] {
    return this.list("diagrams", DIAGRAM_EXTENSIONS)
      .filter((file) => isValidDiagramFileName(file.name))
      .map((file) => this.diagramInfo(file))
      .sort((a, b) => b.updatedAt - a.updatedAt || a.fileName.localeCompare(b.fileName));
  }

  diagramFile(fileName: string): TFile | null {
    if (!isValidDiagramFileName(fileName)) return null;
    return this.file(`diagrams/${fileName}`);
  }

  async readDiagram(fileName: string): Promise<DiagramDoc> {
    const file = this.existingDiagram(fileName);
    return { ...this.diagramInfo(file), source: await this.app.vault.read(file) };
  }

  createDiagram(title: string, type: string, source: string): Promise<DiagramDoc> {
    return this.serialize(async () => {
      if (!isDiagramType(type)) throw new Error("Choose a supported diagram type");
      const fileName = diagramFileName(title, type, (name) => this.file(`diagrams/${name}`) !== null);
      await this.writeText(`diagrams/${fileName}`, withTrailingNewline(source));
      await this.touchMeta();
      return this.readDiagram(fileName);
    });
  }

  saveDiagramSource(fileName: string, source: string): Promise<DiagramDoc> {
    return this.serialize(async () => {
      const file = this.existingDiagram(fileName);
      const text = withTrailingNewline(source);
      await this.app.vault.process(file, () => text);
      await this.touchMeta();
      return { ...this.diagramInfo(file), source: text };
    });
  }

  deleteDiagram(fileName: string): Promise<void> {
    return this.serialize(async () => {
      const file = this.existingDiagram(fileName);
      await this.app.fileManager.trashFile(file);
      await this.touchMeta();
    });
  }

  listSketches(): SketchInfo[] {
    return this.list("sketches", [SKETCH_EXTENSION, ...EXCALIDRAW_EXTENSIONS])
      .filter((file) => isAnySketchName(file.name))
      .map((file) => this.sketchInfo(file))
      .sort((a, b) => b.updatedAt - a.updatedAt || a.fileName.localeCompare(b.fileName));
  }

  sketchFile(fileName: string): TFile | null {
    if (!isAnySketchName(fileName)) return null;
    return this.file(`sketches/${fileName}`);
  }

  /** The vault path of the project's sketches folder (where Excalidraw is asked to create drawings). */
  sketchFolder(): string {
    return projectPath(this.root, "sketches");
  }

  /** Records a change made outside this store (Excalidraw created a drawing in sketches/). */
  touchSketches(): Promise<void> {
    return this.serialize(() => this.touchMeta());
  }

  async readSketch(fileName: string): Promise<SketchDoc> {
    const file = this.existingSketch(fileName);
    const text = await this.app.vault.read(file);
    const parsed = parseSketch(text);
    return { ...this.sketchInfo(file), text, snapshot: parsed.snapshot, ...(parsed.problem ? { problem: parsed.problem } : {}) };
  }

  createSketch(title: string): Promise<SketchDoc> {
    return this.serialize(async () => {
      const fileName = sketchFileName(title, (name) => this.file(`sketches/${name}`) !== null);
      await this.writeText(`sketches/${fileName}`, "{}\n");
      await this.touchMeta();
      return this.readSketch(fileName);
    });
  }

  saveSketch(fileName: string, text: string): Promise<SketchDoc> {
    return this.serialize(async () => {
      const file = this.existingSketch(fileName);
      await this.app.vault.process(file, () => text);
      await this.touchMeta();
      const parsed = parseSketch(text);
      return { ...this.sketchInfo(file), text, snapshot: parsed.snapshot, ...(parsed.problem ? { problem: parsed.problem } : {}) };
    });
  }

  deleteSketch(fileName: string): Promise<void> {
    return this.serialize(async () => {
      const file = this.existingAnySketch(fileName);
      await this.app.fileManager.trashFile(file);
      await this.touchMeta();
    });
  }

  private existingSketch(fileName: string): TFile {
    if (!isValidSketchFileName(fileName)) throw new Error(SKETCH_INVALID);
    const file = this.file(`sketches/${fileName}`);
    if (!file) throw new Error(SKETCH_GONE);
    return file;
  }

  private existingAnySketch(fileName: string): TFile {
    if (!isAnySketchName(fileName)) throw new Error(SKETCH_INVALID);
    const file = this.file(`sketches/${fileName}`);
    if (!file) throw new Error(SKETCH_GONE);
    return file;
  }

  private sketchInfo(file: TFile): SketchInfo {
    return { fileName: file.name, title: sketchTitle(file.name), engine: sketchEngine(file.name), updatedAt: file.stat.mtime };
  }

  exportExists(relative: string): boolean {
    return isAllowedExport(relative) && this.file(relative) !== null;
  }

  /** Writes a diagram export or report file. Only the fixed export locations are allowed (C-1). */
  writeExport(relative: string, data: ArrayBuffer | string): Promise<TFile> {
    return this.serialize(async () => {
      if (!isAllowedExport(relative)) throw new Error("Export path is not allowed");
      const path = projectPath(this.root, relative);
      const existing = this.app.vault.getFileByPath(path);
      if (existing) {
        if (typeof data === "string") await this.app.vault.modify(existing, data);
        else await this.app.vault.modifyBinary(existing, data);
        return existing;
      }
      await ensureFolder(this.app, path.slice(0, path.lastIndexOf("/")));
      return typeof data === "string" ? this.app.vault.create(path, data) : this.app.vault.createBinary(path, data);
    });
  }

  private existingDiagram(fileName: string): TFile {
    if (!isValidDiagramFileName(fileName)) throw new Error(DIAGRAM_INVALID);
    const file = this.file(`diagrams/${fileName}`);
    if (!file) throw new Error(DIAGRAM_GONE);
    return file;
  }

  private diagramInfo(file: TFile): DiagramInfo {
    return { fileName: file.name, title: diagramTitle(file.name), type: diagramTypeForFile(file.name) ?? "", updatedAt: file.stat.mtime };
  }

  adrFile(fileName: string): TFile | null {
    try {
      return this.app.vault.getFileByPath(decisionPath(this.root, fileName));
    } catch {
      return null;
    }
  }

  /** Calls onChange (debounced) after any create/modify/delete/rename under the root. */
  watch(onChange: () => void, delayMs = 300): () => void {
    const prefix = `${this.root}/`;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const hit = (file: TAbstractFile, oldPath?: string) => {
      const inside = file.path.startsWith(prefix) || (typeof oldPath === "string" && oldPath.startsWith(prefix));
      if (!inside) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        onChange();
      }, delayMs);
    };
    const vault = this.app.vault;
    const refs = [
      vault.on("create", (file) => hit(file)),
      vault.on("modify", (file) => hit(file)),
      vault.on("delete", (file) => hit(file)),
      vault.on("rename", (file, oldPath) => hit(file, oldPath)),
    ];
    return () => {
      if (timer) clearTimeout(timer);
      for (const ref of refs) vault.offref(ref);
    };
  }

  private file(relative: string): TFile | null {
    return this.app.vault.getFileByPath(projectPath(this.root, relative));
  }

  private list(folder: string, extensions: string[]): TFile[] {
    const prefix = `${projectPath(this.root, folder)}/`;
    return this.app.vault
      .getFiles()
      .filter((file) => {
        if (!file.path.startsWith(prefix)) return false;
        const rest = file.path.slice(prefix.length);
        return !rest.includes("/") && !file.name.startsWith(".") && extensions.some((ext) => file.name.endsWith(ext));
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private async readJson<T>(relative: string, normalize: (value: unknown) => T): Promise<T> {
    this.problemMap.delete(relative);
    this.unreadable.delete(relative);
    const file = this.file(relative);
    if (!file) return normalize(null);
    try {
      const parsed: unknown = JSON.parse(await this.app.vault.cachedRead(file));
      const normalized = normalize(parsed);
      const problem = shapeProblem(relative, parsed, normalized);
      if (problem) {
        this.problemMap.set(relative, `${relative} could not be read: ${problem}`);
        this.unreadable.add(relative);
      }
      return normalized;
    } catch (error) {
      this.problemMap.set(relative, `${relative} could not be read: ${errorText(error)}`);
      this.unreadable.add(relative);
      return normalize(null);
    }
  }

  /**
   * Re-reads `relative` inside vault.process, applies `mutate` to the normalized document and writes it back,
   * so items edited on disk since the last load are preserved. Refuses files that don't parse, and files
   * whose entries the normalizer would drop (saving would delete them).
   */
  private async updateDoc<T>(relative: string, normalize: (value: unknown) => T, mutate: (doc: T) => T): Promise<T> {
    if (this.unreadable.has(relative)) throw new Error(cannotSave(relative));
    const existing = this.file(relative);
    let result: T | undefined;
    if (!existing) {
      result = mutate(normalize(null));
      await this.writeText(relative, json(result));
    } else {
      await this.app.vault.process(existing, (data) => {
        let parsed: unknown;
        try {
          parsed = JSON.parse(data);
        } catch {
          this.unreadable.add(relative);
          throw new Error(cannotSave(relative));
        }
        const normalized = normalize(parsed);
        const problem = shapeProblem(relative, parsed, normalized);
        if (problem) {
          this.unreadable.add(relative);
          this.problemMap.set(relative, `${relative} could not be read: ${problem}`);
          throw new Error(cannotSave(relative));
        }
        result = mutate(normalized);
        return json(result);
      });
    }
    await this.touchMeta();
    return result as T;
  }

  /**
   * Saves a requirement by id. With `isNew`, an id already taken on disk (another tab or a sync got there first)
   * is renumbered instead of overwriting that item; the returned item carries the id actually stored.
   */
  upsertRequirement(item: Requirement, options: { isNew?: boolean } = {}): Promise<Requirement> {
    return this.serialize(async () => {
      if (!item.statement.trim()) throw new Error("Requirement statement is required");
      let saved = item;
      const doc = await this.updateDoc<RequirementsDoc>(PROJECT_FILES.requirements, normalizeRequirements, (d) => {
        if (options.isNew) {
          saved = { ...item, id: freeId(item.id, d.items, (items) => blankRequirement(item.type, items).id) };
        }
        return { items: replaceById(d.items, saved) };
      });
      return doc.items.find((existing) => existing.id === saved.id) ?? saved;
    });
  }

  deleteRequirement(id: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateDoc<RequirementsDoc>(PROJECT_FILES.requirements, normalizeRequirements, (d) => ({
        items: removeById(d.items, id),
      }));
    });
  }

  upsertQualityItem(item: QualityItem): Promise<QualityItem> {
    return this.serialize(async () => {
      const doc = await this.updateDoc<QualityDoc>(PROJECT_FILES.quality, normalizeQuality, (d) => ({
        ...d,
        items: replaceById(d.items, item),
      }));
      return doc.items.find((existing) => existing.id === item.id) ?? item;
    });
  }

  deleteQualityItem(id: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateDoc<QualityDoc>(PROJECT_FILES.quality, normalizeQuality, (d) => ({
        ...d,
        items: removeById(d.items, id),
      }));
    });
  }

  /** Trade-off notes are keyed by their (leftId, rightId) pair, as in the app; an existing note keeps its id. */
  upsertTradeoff(note: TradeoffNote): Promise<TradeoffNote> {
    return this.serialize(async () => {
      let saved = note;
      await this.updateDoc<QualityDoc>(PROJECT_FILES.quality, normalizeQuality, (d) => {
        const existing = d.tradeoffs.find((t) => t.leftId === note.leftId && t.rightId === note.rightId);
        saved = { ...note, id: existing?.id ?? note.id };
        const others = d.tradeoffs.filter((t) => !(t.leftId === note.leftId && t.rightId === note.rightId));
        return { ...d, tradeoffs: [...others, saved] };
      });
      return saved;
    });
  }

  /** Saves a risk by id; `isNew` renumbers a taken id, as for upsertRequirement. */
  upsertRisk(risk: ArchitectureRisk, options: { isNew?: boolean } = {}): Promise<ArchitectureRisk> {
    return this.serialize(async () => {
      if (!risk.name.trim()) throw new Error("Risk name is required");
      let saved = risk;
      const doc = await this.updateDoc<RisksDoc>(PROJECT_FILES.risks, normalizeRisks, (d) => {
        if (options.isNew) saved = { ...risk, id: freeId(risk.id, d.items, (items) => blankRisk(items).id) };
        return { items: replaceById(d.items, saved) };
      });
      return doc.items.find((existing) => existing.id === saved.id) ?? saved;
    });
  }

  deleteRisk(id: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateDoc<RisksDoc>(PROJECT_FILES.risks, normalizeRisks, (d) => ({ items: removeById(d.items, id) }));
    });
  }

  setPrimaryStyle(styleId: string): Promise<ArchitectureDoc> {
    return this.serialize(async () => {
      if (styleId && !styleById(styleId)) throw new Error("Choose a style from the catalog");
      return this.updateArchitecture((d) => ({ ...d, primaryStyleId: styleId }));
    });
  }

  setIntegrationPattern(value: string): Promise<ArchitectureDoc> {
    return this.serialize(() => this.updateArchitecture((d) => ({ ...d, integrationPattern: value })));
  }

  setRationale(text: string): Promise<ArchitectureDoc> {
    return this.serialize(() => this.updateArchitecture((d) => ({ ...d, rationale: text })));
  }

  upsertBlock(block: BuildingBlock): Promise<BuildingBlock> {
    return this.serialize(async () => {
      const saved: BuildingBlock = {
        ...block,
        name: block.name.trim(),
        responsibility: block.responsibility.trim(),
        technology: block.technology.trim(),
        dependsOn: block.dependsOn.filter((id) => id !== block.id),
      };
      if (!saved.name) throw new Error("Block name is required");
      const doc = await this.updateArchitecture((d) => ({ ...d, blocks: replaceById(d.blocks, saved) }));
      return doc.blocks.find((existing) => existing.id === saved.id) ?? saved;
    });
  }

  removeBlock(id: string): Promise<void> {
    return this.serialize(async () => {
      await this.updateArchitecture((d) => ({
        ...d,
        blocks: removeById(d.blocks, id).map((b) => ({ ...b, dependsOn: b.dependsOn.filter((dep) => dep !== id) })),
      }));
    });
  }

  private updateArchitecture(mutate: (doc: ArchitectureDoc) => ArchitectureDoc): Promise<ArchitectureDoc> {
    return this.updateDoc<ArchitectureDoc>(PROJECT_FILES.architecture, normalizeArchitecture, mutate);
  }

  private async writeJson(relative: string, value: unknown): Promise<void> {
    if (this.unreadable.has(relative)) {
      throw new Error(cannotSave(relative));
    }
    await this.writeText(relative, json(value));
  }

  private async writeText(relative: string, text: string): Promise<void> {
    const path = projectPath(this.root, relative);
    const existing = this.app.vault.getFileByPath(path);
    if (existing) {
      await this.app.vault.process(existing, () => text);
      return;
    }
    const parent = path.slice(0, path.lastIndexOf("/"));
    await ensureFolder(this.app, parent);
    await this.app.vault.create(path, text);
  }

  /**
   * Best-effort: bumps architect.json's `updated` after a data write. A failure here must not fail the save,
   * since the data is already on disk and a retry would write it again (e.g. a duplicate new item).
   */
  private async touchMeta(): Promise<void> {
    try {
      const meta = await this.readMeta();
      await this.writeJson(PROJECT_FILES.meta, { ...meta, updated: new Date().toISOString() });
    } catch {
      // architect.json is unreadable or couldn't be written; the next load reports it.
    }
  }

  private async writeScaffold(name: string, description: string): Promise<void> {
    for (const folder of PROJECT_FOLDERS) await ensureFolder(this.app, projectPath(this.root, folder));
    const now = new Date().toISOString();
    await this.writeText(
      PROJECT_FILES.meta,
      json({ schemaVersion: SCHEMA_VERSION, name, description: description.trim(), created: now, updated: now }),
    );
    const defaults: [string, unknown][] = [
      [PROJECT_FILES.architecture, { primaryStyleId: "", rationale: "", integrationPattern: "", blocks: [] }],
      [PROJECT_FILES.quality, { items: [], tradeoffs: [] }],
      [PROJECT_FILES.requirements, { items: [] }],
      [PROJECT_FILES.risks, { items: [] }],
    ];
    for (const [relative, value] of defaults) {
      if (!this.file(relative)) await this.writeText(relative, json(value));
    }
  }
}
