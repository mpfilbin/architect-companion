import { ADR_STATUSES, adrFileName, adrIdFromFileName, applySupersede, nextAdrId, parseAdr, releaseSupersede, serializeAdr, today } from "../domain/adr";
import type { Adr } from "../domain/types";
import type { FileEntry } from "../kernel/ports/FileSystem";
import type { Yaml } from "../kernel/ports/Yaml";
import { pathTaken } from "./path-taken";
import { decisionPath } from "./paths";
import type { ProjectCore } from "./ProjectCore";

const GONE = "That decision no longer exists";

/** File names that sit in a decisions folder without being a decision. */
const NOT_A_DECISION = /^(readme|index|template)\.md$|^_/i;

/** The decisions: one Markdown file each, numbered, with the supersede links kept in step between files. */
export class DecisionRepository {
  constructor(
    private readonly core: ProjectCore,
    private readonly yaml: Yaml,
  ) {}

  private get files() {
    return this.core.files;
  }

  private get root() {
    return this.core.root;
  }

  private readonly parseYaml = (text: string): unknown => this.yaml.parse(text);
  private readonly stringifyYaml = (value: unknown): string => this.yaml.stringify(value);

  /** Every decision, newest number first. A file whose frontmatter cannot be read is listed and reported as a problem. */
  async list(): Promise<Adr[]> {
    for (const key of [...this.core.problemMap.keys()]) {
      if (key.startsWith("decisions/")) this.core.problemMap.delete(key);
    }
    // A README or index in the folder describes the decisions; it is not one, and saving it would restructure it.
    const files = this.core.list("decisions", [".md"]).filter((file) => !NOT_A_DECISION.test(file.name));
    const adrs = await Promise.all(
      files.map(async (file) => {
        const { adr, problem } = parseAdr(file.name, await this.files.readText(file.path), this.parseYaml);
        if (problem) this.core.problemMap.set(`decisions/${file.name}`, problem);
        return adr;
      }),
    );
    return adrs.sort((a, b) => b.id.localeCompare(a.id));
  }

  async read(fileName: string): Promise<Adr> {
    const file = this.files.file(decisionPath(this.root, fileName));
    if (!file) throw new Error(GONE);
    return parseAdr(fileName, await this.files.readText(file.path), this.parseYaml).adr;
  }

  /** The decision's file, or null when there is none (or the name is not a safe one). */
  file(fileName: string): FileEntry | null {
    try {
      return this.files.file(decisionPath(this.root, fileName));
    } catch {
      return null;
    }
  }

  save(input: Adr): Promise<Adr> {
    return this.core.serialize(() => this.doSave(input));
  }

  delete(fileName: string): Promise<void> {
    return this.core.serialize(() => this.doDelete(fileName));
  }

  /** The next free number: after the decisions there are and the ones that were deleted. */
  private async nextId(existing: Adr[]): Promise<string> {
    return nextAdrId([...existing, ...[...(await this.core.retiredIds())].map((retired) => ({ id: retired }))]);
  }

  private async doSave(input: Adr): Promise<Adr> {
    await this.core.assertKnownFormat();
    const title = input.title.trim();
    if (!title) throw new Error("Decision title is required");
    const existing = await this.list();
    let fileName = input.fileName;
    let id = input.id;
    if (!fileName) {
      id = await this.nextId(existing);
      fileName = adrFileName(id, title);
      if (pathTaken(this.files, decisionPath(this.root, fileName))) {
        throw new Error("A decision with that file name already exists");
      }
    }
    const adrPath = decisionPath(this.root, fileName);
    // An open decision whose file was deleted meanwhile is not brought back by its editor's save.
    if (input.fileName && !this.files.file(adrPath)) throw new Error(GONE);
    const adr: Adr = {
      ...input,
      fileName,
      // A decision whose file name carries no number is numbered now, so that links to it are unambiguous.
      id: id || adrIdFromFileName(fileName) || (await this.nextId(existing)),
      title,
      status: ADR_STATUSES.includes(input.status) ? input.status : "proposed",
      date: input.date || today(),
      tags: input.tags.map((tag) => tag.trim()).filter(Boolean),
    };
    const text = serializeAdr(adr, this.stringifyYaml);
    await this.core.writeText(`decisions/${fileName}`, text);
    const previous = existing.find((item) => item.fileName === fileName);
    await this.rewrite(releaseSupersede(previous, adr, existing));
    await this.rewrite(applySupersede(adr, existing));
    await this.core.touchMeta();
    return parseAdr(fileName, text, this.parseYaml).adr;
  }

  /**
   * Writes another decision back after a supersede changed it. Never one whose frontmatter could not be parsed (that
   * would discard it), nor one that was deleted meanwhile (writing it would bring it back).
   */
  private async rewrite(adr: Adr | null): Promise<void> {
    if (!adr || this.core.problemMap.has(`decisions/${adr.fileName}`)) return;
    if (!this.files.file(decisionPath(this.root, adr.fileName))) return;
    await this.core.writeText(`decisions/${adr.fileName}`, serializeAdr(adr, this.stringifyYaml));
  }

  private async doDelete(fileName: string): Promise<void> {
    await this.core.assertKnownFormat();
    const file = this.files.file(decisionPath(this.root, fileName));
    if (!file) throw new Error(GONE);
    const deleted = parseAdr(fileName, await this.files.readText(file.path), this.parseYaml).adr;
    const others = (await this.list()).filter((item) => item.fileName !== fileName);
    await this.files.trash(file.path);
    // What it superseded is no longer superseded by it.
    await this.rewrite(releaseSupersede(deleted, null, others));
    if (deleted.id) await this.core.retire(deleted.id);
    await this.core.touchMeta();
  }
}
