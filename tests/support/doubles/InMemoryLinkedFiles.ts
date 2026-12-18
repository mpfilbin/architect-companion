import type { LinkedFiles, NoteFile } from "../../../src/report/ports/LinkedFiles";

/** `LinkedFiles` held in memory: a link resolves to the added file with that name. */
export class InMemoryLinkedFiles implements LinkedFiles {
  private readonly stored = new Map<string, { file: NoteFile; text: string }>();

  add(path: string, text: string): this {
    const name = path.slice(path.lastIndexOf("/") + 1);
    const dot = name.indexOf(".");
    this.stored.set(name, { file: { path, name, extension: dot >= 0 ? name.slice(dot + 1) : "", size: text.length }, text });
    return this;
  }

  resolve(target: string): NoteFile | null {
    return this.stored.get(target)?.file ?? null;
  }

  async readText(file: NoteFile): Promise<string> {
    return this.stored.get(file.name)!.text;
  }

  async readBinary(file: NoteFile): Promise<ArrayBuffer> {
    return new TextEncoder().encode(await this.readText(file)).buffer;
  }
}
