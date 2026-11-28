import { normalizePath, parseYaml, stringifyYaml, type App, type TAbstractFile, type TFile } from "obsidian";
import { ADR_STATUSES, adrFileName, applySupersede, nextAdrId, parseAdr, serializeAdr, today } from "../domain/adr";
import { errorText } from "../domain/errors";
import {
  normalizeArchitecture,
  normalizeMeta,
  normalizeQuality,
  normalizeRequirements,
  normalizeRisks,
} from "../domain/normalize";
import { slugify } from "../domain/slug";
import { SCHEMA_VERSION, type Adr, type ProjectMeta, type ProjectSnapshot } from "../domain/types";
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

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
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

  async saveAdr(input: Adr): Promise<Adr> {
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

  async deleteAdr(fileName: string): Promise<void> {
    const file = this.app.vault.getFileByPath(decisionPath(this.root, fileName));
    if (!file) throw new Error(GONE);
    await this.app.fileManager.trashFile(file);
    await this.touchMeta();
  }

  async updateMeta(name: string, description: string): Promise<ProjectMeta> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Project name is required");
    const current = await this.readMeta();
    const next: ProjectMeta = { ...current, name: trimmed, description: description.trim(), updated: new Date().toISOString() };
    await this.writeJson(PROJECT_FILES.meta, next);
    return next;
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
      return normalize(JSON.parse(await this.app.vault.cachedRead(file)));
    } catch (error) {
      this.problemMap.set(relative, `${relative} could not be read: ${errorText(error)}`);
      this.unreadable.add(relative);
      return normalize(null);
    }
  }

  private async writeJson(relative: string, value: unknown): Promise<void> {
    if (this.unreadable.has(relative)) {
      throw new Error(`${relative} could not be read; fix or remove it before saving`);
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

  private async touchMeta(): Promise<void> {
    const meta = await this.readMeta();
    await this.writeJson(PROJECT_FILES.meta, { ...meta, updated: new Date().toISOString() });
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
